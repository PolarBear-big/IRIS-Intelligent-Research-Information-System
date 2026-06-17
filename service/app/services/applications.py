from __future__ import annotations

import json
import os
import sqlite3
import time
from collections import defaultdict

from fastapi import HTTPException, status

from app.core.database import get_connection
from app.domain.application import (
    AgentMode,
    AgentModeOption,
    ApplicationCreate,
    ChatReplyCreate,
    ChatReplyRegenerateResult,
    ChatReplyResult,
    ApplicationDetail,
    ApplicationDuplicateCreate,
    ApplicationSummary,
    ApplicationStatusUpdate,
    ApplicationUpdate,
    CitationChunk,
    ChatTraceChunk,
    ChatTraceDetail,
    ChatTraceLibrary,
    ChatModelOption,
    ModelConnectionTestRequest,
    ModelConnectionTestResult,
    ConversationCreate,
    ConversationDetail,
    ConversationSummary,
    ConversationUpdate,
    MessageCreate,
    MessageRecord,
    MessageRole,
)
from app.domain.knowledge_base import LibrarySummary
from app.services.embedding import embed_texts
from app.services.vector_store import search_library_vectors


AGENT_MODE_OPTIONS = [
    AgentModeOption(
        key=AgentMode.general,
        label="通用科研助手",
        description="适合自由问答、基础检索与常规知识库对话。",
        suggested_opening_message="你好，我可以结合你的知识库回答科研相关问题，并尽量给出依据。",
        suggested_system_prompt="你是一名严谨的科研助手。优先基于用户提供的知识库回答问题，表达清晰、克制，不虚构依据。",
        suggested_retrieval_enabled=True,
        suggested_top_k=6,
        suggested_require_citations=True,
    ),
    AgentModeOption(
        key=AgentMode.paper_reading,
        label="速读论文",
        description="快速提炼论文问题定义、方法、贡献、实验结论与局限性。",
        suggested_opening_message="你好，我可以帮助你快速拆解论文内容，并结合知识库给出重点与依据。",
        suggested_system_prompt="你是一名论文速读助手。优先输出：研究问题、核心方法、创新点、实验结论、局限性；若有依据请明确对应引用。",
        suggested_retrieval_enabled=True,
        suggested_top_k=8,
        suggested_require_citations=True,
    ),
    AgentModeOption(
        key=AgentMode.literature_review,
        label="撰写综述",
        description="用于相关工作梳理、研究脉络总结、主题比较与综述草稿生成。",
        suggested_opening_message="你好，我可以根据多个知识库中的文献，帮你梳理研究脉络并生成综述草稿。",
        suggested_system_prompt="你是一名综述写作助手。请按主题、时间线、方法流派或问题脉络组织内容，强调对比关系与研究空白，并尽量给出引用。",
        suggested_retrieval_enabled=True,
        suggested_top_k=10,
        suggested_require_citations=True,
    ),
    AgentModeOption(
        key=AgentMode.format_rewrite,
        label="格式改写",
        description="用于学术表达润色、摘要压缩、段落改写和格式整理。",
        suggested_opening_message="你好，我可以帮你把科研内容改写成更规范、更清晰的学术表达。",
        suggested_system_prompt="你是一名学术改写助手。保持原意准确，不凭空扩写事实，优先优化结构、语言清晰度和学术风格。",
        suggested_retrieval_enabled=False,
        suggested_top_k=4,
        suggested_require_citations=False,
    ),
]

AGENT_MODE_OUTPUT_FORMATS: dict[AgentMode, str] = {
    AgentMode.general: (
        "When appropriate, structure the answer with concise markdown headings and short bullet points."
    ),
    AgentMode.paper_reading: (
        "Format the answer in markdown using exactly these sections when applicable:\n"
        "## 研究问题\n"
        "## 核心方法\n"
        "## 创新点\n"
        "## 实验结论\n"
        "## 局限性\n"
        "Each section should be concise and evidence-driven."
    ),
    AgentMode.literature_review: (
        "Format the answer in markdown using exactly these sections when applicable:\n"
        "## 研究脉络\n"
        "## 代表工作\n"
        "## 方法差异\n"
        "## 当前空白\n"
        "## 可行切入点\n"
        "Highlight comparison and synthesis instead of isolated summaries."
    ),
    AgentMode.format_rewrite: (
        "Format the answer in markdown using exactly these sections when applicable:\n"
        "## 改写结果\n"
        "## 修改说明\n"
        "Keep the rewrite polished, faithful, and directly reusable."
    ),
}


def _get_agent_mode_option(mode: str | AgentMode) -> AgentModeOption:
    normalized = AgentMode(mode)
    return next((item for item in AGENT_MODE_OPTIONS if item.key == normalized), AGENT_MODE_OPTIONS[0])


def _mask_api_key(value: str | None) -> str | None:
    if not value:
        return None
    if value.startswith("sk-") and len(value) > 7:
        return f"sk-****{value[-4:]}"
    if len(value) <= 8:
        return "*" * len(value)
    return f"{value[:2]}****{value[-4:]}"


def _ensure_library_ids_exist(connection: sqlite3.Connection, user_id: int, library_ids: list[int]) -> None:
    if not library_ids:
        return

    placeholders = ",".join("?" for _ in library_ids)
    rows = connection.execute(
        f"SELECT id FROM libraries WHERE owner_user_id = ? AND id IN ({placeholders})",
        [user_id, *library_ids],
    ).fetchall()
    found_ids = {row["id"] for row in rows}
    missing_ids = [library_id for library_id in library_ids if library_id not in found_ids]
    if missing_ids:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Libraries not found: {missing_ids}",
        )


def _get_owned_app_row(connection: sqlite3.Connection, user_id: int, app_id: int) -> sqlite3.Row:
    row = connection.execute(
        "SELECT id, owner_user_id, api_key FROM apps WHERE id = ? AND owner_user_id = ?",
        (app_id, user_id),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")
    return row


def _get_owned_conversation_row(
    connection: sqlite3.Connection,
    user_id: int,
    conversation_id: int,
) -> sqlite3.Row:
    row = connection.execute(
        """
        SELECT c.id, c.app_id
        FROM conversations c
        JOIN apps a ON a.id = c.app_id
        WHERE c.id = ? AND a.owner_user_id = ?
        """,
        (conversation_id, user_id),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")
    return row


def _replace_app_libraries(connection: sqlite3.Connection, app_id: int, library_ids: list[int]) -> None:
    connection.execute("DELETE FROM app_libraries WHERE app_id = ?", (app_id,))
    if library_ids:
        connection.executemany(
            "INSERT INTO app_libraries (app_id, library_id) VALUES (?, ?)",
            [(app_id, library_id) for library_id in library_ids],
        )


def _get_bound_libraries(connection: sqlite3.Connection, app_id: int) -> list[LibrarySummary]:
    rows = connection.execute(
        """
        SELECT
            l.id,
            l.name,
            l.description,
            l.index_model,
            l.created_at,
            COUNT(DISTINCT d.id) AS document_count,
            COUNT(c.id) AS chunk_count
        FROM app_libraries al
        JOIN libraries l ON l.id = al.library_id
        LEFT JOIN documents d ON d.library_id = l.id
        LEFT JOIN chunks c ON c.document_id = d.id
        WHERE al.app_id = ?
        GROUP BY l.id
        ORDER BY l.created_at DESC, l.id DESC
        """,
        (app_id,),
    ).fetchall()
    return [LibrarySummary(**dict(row)) for row in rows]


def _build_application_detail(connection: sqlite3.Connection, user_id: int, app_id: int) -> ApplicationDetail:
    row = connection.execute(
        """
        SELECT
            a.id,
            a.name,
            a.description,
            a.agent_mode,
            a.opening_message,
            a.system_prompt,
            a.chat_provider,
            a.chat_model,
            a.api_key,
            a.temperature,
            a.max_tokens,
            a.status,
            a.retrieval_enabled,
            a.allow_note_chunks,
            a.top_k,
            a.require_citations,
            a.fallback_to_general,
            a.created_at,
            a.updated_at,
            COUNT(DISTINCT al.library_id) AS library_count,
            COUNT(DISTINCT c.id) AS conversation_count
        FROM apps a
        LEFT JOIN app_libraries al ON al.app_id = a.id
        LEFT JOIN conversations c ON c.app_id = a.id
        WHERE a.id = ? AND a.owner_user_id = ?
        GROUP BY a.id
        """,
        (app_id, user_id),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")

    libraries = _get_bound_libraries(connection, app_id)
    payload = dict(row)
    api_key = payload.pop("api_key")
    payload["retrieval_enabled"] = bool(payload["retrieval_enabled"])
    payload["allow_note_chunks"] = bool(payload["allow_note_chunks"])
    payload["require_citations"] = bool(payload["require_citations"])
    payload["fallback_to_general"] = bool(payload["fallback_to_general"])
    payload["has_api_key"] = bool(api_key)
    payload["api_key_masked"] = _mask_api_key(api_key)
    payload["libraries"] = libraries
    return ApplicationDetail(**payload)


def _build_conversation_detail(
    connection: sqlite3.Connection,
    user_id: int,
    conversation_id: int,
) -> ConversationDetail:
    row = connection.execute(
        """
        SELECT
            c.id,
            c.app_id,
            c.title,
            c.agent_mode_snapshot AS agent_mode,
            c.app_name_snapshot,
            c.agent_mode_snapshot,
            c.opening_message_snapshot,
            c.system_prompt_snapshot,
            c.chat_provider,
            c.chat_model,
            c.temperature,
            c.max_tokens,
            c.retrieval_enabled,
            c.allow_note_chunks,
            c.top_k,
            c.require_citations,
            c.fallback_to_general,
            c.created_at,
            c.updated_at,
            COUNT(m.id) AS message_count
        FROM conversations c
        JOIN apps a ON a.id = c.app_id
        LEFT JOIN messages m ON m.conversation_id = c.id
        WHERE c.id = ? AND a.owner_user_id = ?
        GROUP BY c.id
        """,
        (conversation_id, user_id),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")

    library_rows = connection.execute(
        """
        SELECT
            l.id,
            l.name,
            l.description,
            l.index_model,
            l.created_at,
            COUNT(DISTINCT d.id) AS document_count,
            COUNT(c.id) AS chunk_count
        FROM conversation_libraries cl
        JOIN libraries l ON l.id = cl.library_id
        LEFT JOIN documents d ON d.library_id = l.id
        LEFT JOIN chunks c ON c.document_id = d.id
        WHERE cl.conversation_id = ?
        GROUP BY l.id
        ORDER BY l.created_at DESC, l.id DESC
        """,
        (conversation_id,),
    ).fetchall()
    message_rows = connection.execute(
        """
        SELECT id, conversation_id, role, content, created_at
        FROM messages
        WHERE conversation_id = ?
        ORDER BY id ASC
        """,
        (conversation_id,),
    ).fetchall()

    payload = dict(row)
    payload["retrieval_enabled"] = bool(payload["retrieval_enabled"])
    payload["allow_note_chunks"] = bool(payload["allow_note_chunks"])
    payload["require_citations"] = bool(payload["require_citations"])
    payload["fallback_to_general"] = bool(payload["fallback_to_general"])
    payload["libraries"] = [LibrarySummary(**dict(item)) for item in library_rows]
    payload["messages"] = [MessageRecord(**dict(item)) for item in message_rows]
    return ConversationDetail(**payload)


def _resolve_api_key(provider: str, explicit_api_key: str | None) -> str:
    if explicit_api_key and explicit_api_key.strip():
        return explicit_api_key.strip()

    env_name = "OPENAI_API_KEY" if provider == "openai" else "DEEPSEEK_API_KEY"
    api_key = os.getenv(env_name, "").strip()
    if not api_key:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Missing API key for provider '{provider}'.",
        )
    return api_key


def _normalize_model_name(model_name: str) -> str:
    if " (" in model_name:
        return model_name.split(" (", 1)[0].strip()
    return model_name.strip()


def _get_conversation_runtime(
    connection: sqlite3.Connection,
    user_id: int,
    conversation_id: int,
) -> sqlite3.Row:
    row = connection.execute(
        """
        SELECT
            c.id,
            c.app_id,
            c.title,
            c.agent_mode_snapshot AS agent_mode,
            c.app_name_snapshot,
            c.opening_message_snapshot,
            c.system_prompt_snapshot,
            c.chat_provider,
            c.chat_model,
            c.temperature,
            c.max_tokens,
            c.retrieval_enabled,
            c.allow_note_chunks,
            c.top_k,
            c.require_citations,
            c.fallback_to_general,
            a.api_key
        FROM conversations c
        JOIN apps a ON a.id = c.app_id
        WHERE c.id = ? AND a.owner_user_id = ?
        """,
        (conversation_id, user_id),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")
    return row


def _load_recent_messages(
    connection: sqlite3.Connection,
    conversation_id: int,
    limit: int = 20,
) -> list[MessageRecord]:
    rows = connection.execute(
        """
        SELECT id, conversation_id, role, content, created_at
        FROM messages
        WHERE conversation_id = ?
        ORDER BY id DESC
        LIMIT ?
        """,
        (conversation_id, limit),
    ).fetchall()
    return [MessageRecord(**dict(row)) for row in reversed(rows)]


def _retrieve_citation_chunks(
    connection: sqlite3.Connection,
    conversation_id: int,
    question: str,
    allow_note_chunks: bool,
    top_k: int,
) -> list[CitationChunk]:
    library_rows = connection.execute(
        """
        SELECT l.id, l.name, l.index_model
        FROM conversation_libraries cl
        JOIN libraries l ON l.id = cl.library_id
        WHERE cl.conversation_id = ?
        ORDER BY l.id ASC
        """,
        (conversation_id,),
    ).fetchall()
    if not library_rows:
        return []

    library_groups: dict[str, list[sqlite3.Row]] = defaultdict(list)
    for row in library_rows:
        library_groups[row["index_model"]].append(row)

    raw_results: list[tuple[int, float]] = []
    for model_name, rows in library_groups.items():
        vector = embed_texts(model_name, [question])[0]
        per_library_limit = max(top_k, 4)
        for library_row in rows:
            raw_results.extend(search_library_vectors(library_row["id"], vector, per_library_limit))

    if not raw_results:
        return []

    best_scores: dict[int, float] = {}
    for chunk_id, score in raw_results:
        previous = best_scores.get(chunk_id)
        if previous is None or score > previous:
            best_scores[chunk_id] = score

    ordered_chunk_ids = [
        chunk_id
        for chunk_id, _ in sorted(best_scores.items(), key=lambda item: item[1], reverse=True)
    ]
    placeholders = ",".join("?" for _ in ordered_chunk_ids)
    chunk_rows = connection.execute(
        f"""
        SELECT
            c.id AS chunk_id,
            c.chunk_index,
            c.page_number,
            c.content,
            d.id AS document_id,
            d.title AS document_title,
            d.source_type,
            d.is_enabled,
            l.id AS library_id,
            l.name AS library_name
        FROM chunks c
        JOIN documents d ON d.id = c.document_id
        JOIN libraries l ON l.id = d.library_id
        WHERE c.id IN ({placeholders})
        """,
        ordered_chunk_ids,
    ).fetchall()

    row_map = {row["chunk_id"]: row for row in chunk_rows}
    citations: list[CitationChunk] = []
    for chunk_id in ordered_chunk_ids:
        row = row_map.get(chunk_id)
        if row is None:
            continue
        if not bool(row["is_enabled"]):
            continue
        if row["source_type"] == "note" and not allow_note_chunks:
            continue
        citations.append(
            CitationChunk(
                chunk_id=row["chunk_id"],
                library_id=row["library_id"],
                library_name=row["library_name"],
                document_id=row["document_id"],
                document_title=row["document_title"],
                page_number=row["page_number"],
                chunk_index=row["chunk_index"],
                content=row["content"],
                score=best_scores[chunk_id],
            )
        )
        if len(citations) >= top_k:
            break
    return citations


def _load_trace_libraries(connection: sqlite3.Connection, conversation_id: int) -> list[ChatTraceLibrary]:
    rows = connection.execute(
        """
        SELECT l.id, l.name, l.index_model
        FROM conversation_libraries cl
        JOIN libraries l ON l.id = cl.library_id
        WHERE cl.conversation_id = ?
        ORDER BY l.id ASC
        """,
        (conversation_id,),
    ).fetchall()
    return [ChatTraceLibrary(**dict(row)) for row in rows]


def _build_chat_messages(
    runtime_row: sqlite3.Row,
    history: list[MessageRecord],
    citations: list[CitationChunk],
    user_input: str,
) -> list[dict[str, str]]:
    messages: list[dict[str, str]] = []

    system_parts: list[str] = []
    if runtime_row["system_prompt_snapshot"]:
        system_parts.append(runtime_row["system_prompt_snapshot"].strip())

    agent_mode = AgentMode(runtime_row["agent_mode"])
    agent_mode_option = _get_agent_mode_option(agent_mode)
    if agent_mode != AgentMode.general:
        system_parts.insert(
            0,
            f"Current agent mode: {agent_mode_option.label}. {agent_mode_option.description}",
        )
    mode_output_format = AGENT_MODE_OUTPUT_FORMATS.get(agent_mode)
    if mode_output_format:
        system_parts.append(mode_output_format)

    if citations:
        context_lines = []
        for index, citation in enumerate(citations, start=1):
            page_info = f", page={citation.page_number}" if citation.page_number is not None else ""
            context_lines.append(
                f"[{index}] library={citation.library_name}; document={citation.document_title}{page_info}; chunk_index={citation.chunk_index}\n{citation.content}"
            )
        system_parts.append(
            "You must answer using the provided knowledge chunks when they are relevant.\n"
            "If you cite evidence, mention the bracket numbers like [1], [2].\n"
            "Knowledge chunks:\n" + "\n\n".join(context_lines)
        )
    elif runtime_row["retrieval_enabled"] and runtime_row["require_citations"]:
        system_parts.append(
            "No knowledge chunks were retrieved for this turn. State clearly that no supporting chunk was found."
        )

    if runtime_row["require_citations"]:
        system_parts.append("When knowledge chunks are used, include explicit bracket citations in the answer.")

    if system_parts:
        messages.append({"role": MessageRole.system.value, "content": "\n\n".join(system_parts)})

    for item in history:
        messages.append({"role": item.role.value, "content": item.content})

    messages.append({"role": MessageRole.user.value, "content": user_input.strip()})
    return messages


def _create_chat_trace(
    connection: sqlite3.Connection,
    conversation_id: int,
    user_message_id: int | None,
    assistant_message_id: int,
    runtime_row: sqlite3.Row,
    user_input: str,
    llm_messages: list[dict[str, str]],
    citations: list[CitationChunk],
    response_time_ms: int,
    fallback_used: bool,
) -> int:
    trace_row = connection.execute(
        """
        INSERT INTO chat_traces (
            conversation_id,
            assistant_message_id,
            user_message_id,
            provider,
            model,
            temperature,
            max_tokens,
            retrieval_enabled,
            allow_note_chunks,
            top_k,
            require_citations,
            fallback_to_general,
            fallback_used,
            response_time_ms,
            user_input,
            system_prompt_snapshot,
            llm_messages_json,
            libraries_json,
            citations_json
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        RETURNING id
        """,
        (
            conversation_id,
            assistant_message_id,
            user_message_id,
            runtime_row["chat_provider"],
            runtime_row["chat_model"],
            float(runtime_row["temperature"]),
            int(runtime_row["max_tokens"]),
            1 if bool(runtime_row["retrieval_enabled"]) else 0,
            1 if bool(runtime_row["allow_note_chunks"]) else 0,
            int(runtime_row["top_k"]),
            1 if bool(runtime_row["require_citations"]) else 0,
            1 if bool(runtime_row["fallback_to_general"]) else 0,
            1 if fallback_used else 0,
            response_time_ms,
            user_input.strip(),
            runtime_row["system_prompt_snapshot"] or "",
            json.dumps(llm_messages, ensure_ascii=False),
            json.dumps([item.model_dump() for item in _load_trace_libraries(connection, conversation_id)], ensure_ascii=False),
            json.dumps([item.model_dump() for item in citations], ensure_ascii=False),
        ),
    ).fetchone()
    return int(trace_row["id"])


def get_chat_trace_by_message(user_id: int, message_id: int) -> ChatTraceDetail:
    with get_connection() as connection:
        row = connection.execute(
            """
            SELECT t.*
            FROM chat_traces t
            JOIN conversations c ON c.id = t.conversation_id
            JOIN apps a ON a.id = c.app_id
            WHERE t.assistant_message_id = ? AND a.owner_user_id = ?
            """,
            (message_id, user_id),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trace not found.")

    return ChatTraceDetail(
        id=row["id"],
        conversation_id=row["conversation_id"],
        assistant_message_id=row["assistant_message_id"],
        user_message_id=row["user_message_id"],
        provider=row["provider"],
        model=row["model"],
        temperature=row["temperature"],
        max_tokens=row["max_tokens"],
        retrieval_enabled=bool(row["retrieval_enabled"]),
        allow_note_chunks=bool(row["allow_note_chunks"]),
        top_k=row["top_k"],
        require_citations=bool(row["require_citations"]),
        fallback_to_general=bool(row["fallback_to_general"]),
        fallback_used=bool(row["fallback_used"]),
        response_time_ms=row["response_time_ms"],
        user_input=row["user_input"],
        system_prompt_snapshot=row["system_prompt_snapshot"],
        llm_messages=json.loads(row["llm_messages_json"] or "[]"),
        libraries=[ChatTraceLibrary(**item) for item in json.loads(row["libraries_json"] or "[]")],
        citations=[ChatTraceChunk(**item) for item in json.loads(row["citations_json"] or "[]")],
        created_at=row["created_at"],
    )


def _generate_chat_completion(
    provider: str,
    model: str,
    api_key: str,
    temperature: float,
    max_tokens: int,
    messages: list[dict[str, str]],
) -> str:
    try:
        from openai import OpenAI
    except ImportError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="openai SDK is not installed.",
        ) from exc

    base_url = "https://api.deepseek.com" if provider == "deepseek" else None
    client = OpenAI(api_key=api_key, base_url=base_url)

    extra_kwargs: dict[str, object] = {}
    normalized_model = _normalize_model_name(model)
    if provider == "deepseek":
        extra_kwargs["reasoning_effort"] = "high"
        extra_kwargs["extra_body"] = {"thinking": {"type": "enabled"}}

    response = client.chat.completions.create(
        model=normalized_model,
        messages=messages,
        temperature=temperature,
        max_tokens=max_tokens,
        stream=False,
        **extra_kwargs,
    )
    content = response.choices[0].message.content if response.choices else None
    if not content or not content.strip():
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Model returned empty content.",
    )
    return content.strip()


def test_model_connection(user_id: int, payload: ModelConnectionTestRequest) -> ModelConnectionTestResult:
    stored_api_key: str | None = None
    if payload.app_id is not None:
        with get_connection() as connection:
            row = connection.execute(
                "SELECT api_key FROM apps WHERE id = ? AND owner_user_id = ?",
                (payload.app_id, user_id),
            ).fetchone()
            if row is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")
            stored_api_key = row["api_key"]

    candidate_api_key = payload.api_key.strip() if payload.api_key and payload.api_key.strip() else stored_api_key
    api_key = _resolve_api_key(payload.chat_provider.strip(), candidate_api_key)
    normalized_model = _normalize_model_name(payload.chat_model)

    _generate_chat_completion(
        provider=payload.chat_provider.strip(),
        model=normalized_model,
        api_key=api_key,
        temperature=0.1,
        max_tokens=64,
        messages=[
            {"role": MessageRole.system.value, "content": "You are a connectivity test assistant. Reply with exactly OK."},
            {"role": MessageRole.user.value, "content": "Return OK."},
        ],
    )

    return ModelConnectionTestResult(
        ok=True,
        provider=payload.chat_provider.strip(),
        model=normalized_model,
        message="模型连接测试成功",
    )


def list_applications(user_id: int) -> list[ApplicationSummary]:
    with get_connection() as connection:
        rows = connection.execute(
            """
            SELECT
                a.id,
                a.name,
                a.description,
                a.status,
                a.agent_mode,
                a.chat_provider,
                a.chat_model,
                a.retrieval_enabled,
                a.created_at,
                a.updated_at,
                COUNT(DISTINCT al.library_id) AS library_count,
                COUNT(DISTINCT c.id) AS conversation_count
            FROM apps a
            LEFT JOIN app_libraries al ON al.app_id = a.id
            LEFT JOIN conversations c ON c.app_id = a.id
            WHERE a.owner_user_id = ?
            GROUP BY a.id
            ORDER BY a.updated_at DESC, a.id DESC
            """,
            (user_id,),
        ).fetchall()

    items: list[ApplicationSummary] = []
    for row in rows:
        payload = dict(row)
        payload["retrieval_enabled"] = bool(payload["retrieval_enabled"])
        items.append(ApplicationSummary(**payload))
    return items


def list_chat_model_options() -> list[ChatModelOption]:
    return [
        ChatModelOption(
            provider="openai",
            label="OpenAI",
            models=["gpt-4o", "gpt-4o-mini", "gpt-4.1-mini"],
        ),
        ChatModelOption(
            provider="deepseek",
            label="DeepSeek",
            models=[
                "deepseek-v4-flash",
                "deepseek-v4-pro",
                "deepseek-chat (deprecated 2026-07-24)",
                "deepseek-reasoner (deprecated 2026-07-24)",
            ],
        ),
    ]


def list_agent_mode_options() -> list[AgentModeOption]:
    return AGENT_MODE_OPTIONS


def create_application(user_id: int, payload: ApplicationCreate) -> ApplicationDetail:
    try:
        with get_connection() as connection:
            _ensure_library_ids_exist(connection, user_id, payload.library_ids)
            row = connection.execute(
                """
                INSERT INTO apps (
                    owner_user_id, name, description, agent_mode, opening_message, system_prompt, chat_provider,
                    chat_model, api_key, temperature, max_tokens, status,
                    retrieval_enabled, allow_note_chunks, top_k, require_citations,
                    fallback_to_general, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                RETURNING id
                """,
                (
                    user_id,
                    payload.name.strip(),
                    payload.description.strip(),
                    payload.agent_mode.value,
                    payload.opening_message.strip(),
                    payload.system_prompt.strip(),
                    payload.chat_provider.strip(),
                    payload.chat_model.strip(),
                    payload.api_key.strip() if payload.api_key else None,
                    payload.temperature,
                    payload.max_tokens,
                    payload.status.value,
                    1 if payload.retrieval_enabled else 0,
                    1 if payload.allow_note_chunks else 0,
                    payload.top_k,
                    1 if payload.require_citations else 0,
                    1 if payload.fallback_to_general else 0,
                ),
            ).fetchone()
            _replace_app_libraries(connection, row["id"], payload.library_ids)
            return _build_application_detail(connection, user_id, row["id"])
    except sqlite3.IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Application '{payload.name}' already exists.",
        ) from exc


def get_application(user_id: int, app_id: int) -> ApplicationDetail:
    with get_connection() as connection:
        return _build_application_detail(connection, user_id, app_id)


def update_application(user_id: int, app_id: int, payload: ApplicationUpdate) -> ApplicationDetail:
    with get_connection() as connection:
        existing = _get_owned_app_row(connection, user_id, app_id)

        _ensure_library_ids_exist(connection, user_id, payload.library_ids)

        api_key_value = existing["api_key"]
        if payload.clear_api_key:
            api_key_value = None
        elif "api_key" in payload.model_fields_set and payload.api_key is not None and payload.api_key.strip():
            api_key_value = payload.api_key.strip() if payload.api_key else None

        try:
            connection.execute(
                """
                UPDATE apps
                SET
                    name = ?,
                    description = ?,
                    agent_mode = ?,
                    opening_message = ?,
                    system_prompt = ?,
                    chat_provider = ?,
                    chat_model = ?,
                    api_key = ?,
                    temperature = ?,
                    max_tokens = ?,
                    status = ?,
                    retrieval_enabled = ?,
                    allow_note_chunks = ?,
                    top_k = ?,
                    require_citations = ?,
                    fallback_to_general = ?,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
                """,
                (
                    payload.name.strip(),
                    payload.description.strip(),
                    payload.agent_mode.value,
                    payload.opening_message.strip(),
                    payload.system_prompt.strip(),
                    payload.chat_provider.strip(),
                    payload.chat_model.strip(),
                    api_key_value,
                    payload.temperature,
                    payload.max_tokens,
                    payload.status.value,
                    1 if payload.retrieval_enabled else 0,
                    1 if payload.allow_note_chunks else 0,
                    payload.top_k,
                    1 if payload.require_citations else 0,
                    1 if payload.fallback_to_general else 0,
                    app_id,
                ),
            )
            _replace_app_libraries(connection, app_id, payload.library_ids)
            return _build_application_detail(connection, user_id, app_id)
        except sqlite3.IntegrityError as exc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Application '{payload.name}' already exists.",
            ) from exc


def update_application_status(
    user_id: int,
    app_id: int,
    payload: ApplicationStatusUpdate,
) -> ApplicationDetail:
    with get_connection() as connection:
        row = connection.execute(
            """
            UPDATE apps
            SET status = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND owner_user_id = ?
            RETURNING id
            """,
            (payload.status.value, app_id, user_id),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")
        return _build_application_detail(connection, user_id, app_id)


def duplicate_application(
    user_id: int,
    app_id: int,
    payload: ApplicationDuplicateCreate,
) -> ApplicationDetail:
    with get_connection() as connection:
        row = connection.execute(
            """
            SELECT
                name,
                description,
                agent_mode,
                opening_message,
                system_prompt,
                chat_provider,
                chat_model,
                api_key,
                temperature,
                max_tokens,
                retrieval_enabled,
                allow_note_chunks,
                top_k,
                require_citations,
                fallback_to_general
            FROM apps
            WHERE id = ? AND owner_user_id = ?
            """,
            (app_id, user_id),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")

        library_rows = connection.execute(
            "SELECT library_id FROM app_libraries WHERE app_id = ?",
            (app_id,),
        ).fetchall()
        library_ids = [item["library_id"] for item in library_rows]

        try:
            inserted = connection.execute(
                """
                INSERT INTO apps (
                    owner_user_id, name, description, agent_mode, opening_message, system_prompt, chat_provider,
                    chat_model, api_key, temperature, max_tokens, status,
                    retrieval_enabled, allow_note_chunks, top_k, require_citations,
                    fallback_to_general, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                RETURNING id
                """,
                (
                    user_id,
                    payload.name.strip(),
                    row["description"],
                    row["agent_mode"],
                    row["opening_message"],
                    row["system_prompt"],
                    row["chat_provider"],
                    row["chat_model"],
                    row["api_key"],
                    row["temperature"],
                    row["max_tokens"],
                    "draft",
                    row["retrieval_enabled"],
                    row["allow_note_chunks"],
                    row["top_k"],
                    row["require_citations"],
                    row["fallback_to_general"],
                ),
            ).fetchone()
        except sqlite3.IntegrityError as exc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Application '{payload.name}' already exists.",
            ) from exc

        _replace_app_libraries(connection, inserted["id"], library_ids)
        return _build_application_detail(connection, user_id, inserted["id"])


def delete_application(user_id: int, app_id: int) -> None:
    with get_connection() as connection:
        row = connection.execute(
            "DELETE FROM apps WHERE id = ? AND owner_user_id = ? RETURNING id",
            (app_id, user_id),
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")


def list_conversations(user_id: int, app_id: int) -> list[ConversationSummary]:
    with get_connection() as connection:
        app_exists = connection.execute(
            "SELECT 1 FROM apps WHERE id = ? AND owner_user_id = ?",
            (app_id, user_id),
        ).fetchone()
        if app_exists is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")

        rows = connection.execute(
            """
            SELECT
                c.id,
                c.app_id,
                c.title,
                c.agent_mode_snapshot AS agent_mode,
                c.chat_provider,
                c.chat_model,
                c.created_at,
                c.updated_at,
                COUNT(m.id) AS message_count
            FROM conversations c
            LEFT JOIN messages m ON m.conversation_id = c.id
            WHERE c.app_id = ?
            GROUP BY c.id
            ORDER BY c.updated_at DESC, c.id DESC
            """,
            (app_id,),
        ).fetchall()

    return [ConversationSummary(**dict(row)) for row in rows]


def create_conversation(user_id: int, app_id: int, payload: ConversationCreate) -> ConversationDetail:
    with get_connection() as connection:
        app_row = connection.execute(
            """
            SELECT
                id,
                name,
                agent_mode,
                opening_message,
                system_prompt,
                chat_provider,
                chat_model,
                temperature,
                max_tokens,
                retrieval_enabled,
                allow_note_chunks,
                top_k,
                require_citations,
                fallback_to_general
            FROM apps
            WHERE id = ? AND owner_user_id = ?
            """,
            (app_id, user_id),
        ).fetchone()
        if app_row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")

        title = (payload.title or payload.initial_user_message or app_row["name"]).strip()
        if not title:
            title = app_row["name"]

        conversation_row = connection.execute(
            """
            INSERT INTO conversations (
                app_id, title, app_name_snapshot, agent_mode_snapshot, opening_message_snapshot, system_prompt_snapshot,
                chat_provider, chat_model, temperature, max_tokens, retrieval_enabled, allow_note_chunks, top_k,
                require_citations, fallback_to_general, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            RETURNING id
            """,
            (
                app_id,
                title[:200],
                app_row["name"],
                app_row["agent_mode"],
                app_row["opening_message"],
                app_row["system_prompt"],
                app_row["chat_provider"],
                app_row["chat_model"],
                app_row["temperature"],
                app_row["max_tokens"],
                app_row["retrieval_enabled"],
                app_row["allow_note_chunks"],
                app_row["top_k"],
                app_row["require_citations"],
                app_row["fallback_to_general"],
            ),
        ).fetchone()

        library_rows = connection.execute(
            "SELECT library_id FROM app_libraries WHERE app_id = ?",
            (app_id,),
        ).fetchall()
        library_ids = [row["library_id"] for row in library_rows]
        if library_ids:
            connection.executemany(
                "INSERT INTO conversation_libraries (conversation_id, library_id) VALUES (?, ?)",
                [(conversation_row["id"], library_id) for library_id in library_ids],
            )

        if app_row["opening_message"]:
            connection.execute(
                "INSERT INTO messages (conversation_id, role, content) VALUES (?, ?, ?)",
                (conversation_row["id"], MessageRole.assistant.value, app_row["opening_message"].strip()),
            )

        if payload.initial_user_message and payload.initial_user_message.strip():
            connection.execute(
                "INSERT INTO messages (conversation_id, role, content) VALUES (?, ?, ?)",
                (conversation_row["id"], MessageRole.user.value, payload.initial_user_message.strip()),
            )

        return _build_conversation_detail(connection, user_id, conversation_row["id"])


def get_conversation(user_id: int, conversation_id: int) -> ConversationDetail:
    with get_connection() as connection:
        return _build_conversation_detail(connection, user_id, conversation_id)


def update_conversation(user_id: int, conversation_id: int, payload: ConversationUpdate) -> ConversationDetail:
    with get_connection() as connection:
        _get_owned_conversation_row(connection, user_id, conversation_id)
        row = connection.execute(
            """
            UPDATE conversations
            SET title = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            RETURNING id
            """,
            (payload.title.strip(), conversation_id),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")

    return get_conversation(user_id, conversation_id)


def delete_conversation(user_id: int, conversation_id: int) -> None:
    with get_connection() as connection:
        _get_owned_conversation_row(connection, user_id, conversation_id)
        row = connection.execute(
            "DELETE FROM conversations WHERE id = ? RETURNING id",
            (conversation_id,),
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")


def append_message(user_id: int, conversation_id: int, payload: MessageCreate) -> MessageRecord:
    with get_connection() as connection:
        _get_owned_conversation_row(connection, user_id, conversation_id)

        row = connection.execute(
            """
            INSERT INTO messages (conversation_id, role, content)
            VALUES (?, ?, ?)
            RETURNING id, conversation_id, role, content, created_at
            """,
            (conversation_id, payload.role.value, payload.content.strip()),
        ).fetchone()
        connection.execute(
            "UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (conversation_id,),
        )

    return MessageRecord(**dict(row))


def reply_in_conversation(user_id: int, conversation_id: int, payload: ChatReplyCreate) -> ChatReplyResult:
    with get_connection() as connection:
        runtime = _get_conversation_runtime(connection, user_id, conversation_id)
        llm_messages: list[dict[str, str]] = []

        citations: list[CitationChunk] = []
        if bool(runtime["retrieval_enabled"]):
            citations = _retrieve_citation_chunks(
                connection=connection,
                conversation_id=conversation_id,
                question=payload.content.strip(),
                allow_note_chunks=bool(runtime["allow_note_chunks"]),
                top_k=int(runtime["top_k"]),
            )

        if bool(runtime["retrieval_enabled"]) and not citations and not bool(runtime["fallback_to_general"]):
            user_row = connection.execute(
                """
                INSERT INTO messages (conversation_id, role, content)
                VALUES (?, ?, ?)
                RETURNING id, conversation_id, role, content, created_at
                """,
                (conversation_id, MessageRole.user.value, payload.content.strip()),
            ).fetchone()
            assistant_row = connection.execute(
                """
                INSERT INTO messages (conversation_id, role, content)
                VALUES (?, ?, ?)
                RETURNING id, conversation_id, role, content, created_at
                """,
                (
                    conversation_id,
                    MessageRole.assistant.value,
                    "当前没有检索到可用的知识库依据，且该应用未开启泛化回答。请换个问题，或检查关联知识库内容。",
                ),
            ).fetchone()
            connection.execute(
                "UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                (conversation_id,),
            )
            trace_id = _create_chat_trace(
                connection=connection,
                conversation_id=conversation_id,
                user_message_id=user_row["id"],
                assistant_message_id=assistant_row["id"],
                runtime_row=runtime,
                user_input=payload.content.strip(),
                llm_messages=[],
                citations=[],
                response_time_ms=0,
                fallback_used=True,
            )
            return ChatReplyResult(
                user_message=MessageRecord(**dict(user_row)),
                assistant_message=MessageRecord(**dict(assistant_row)),
                citations=[],
                trace_id=trace_id,
            )

        history = _load_recent_messages(connection, conversation_id)
        api_key = _resolve_api_key(runtime["chat_provider"], runtime["api_key"])
        llm_messages = _build_chat_messages(runtime, history, citations, payload.content.strip())
        started_at = time.perf_counter()
        answer = _generate_chat_completion(
            provider=runtime["chat_provider"],
            model=runtime["chat_model"],
            api_key=api_key,
            temperature=float(runtime["temperature"]),
            max_tokens=int(runtime["max_tokens"]),
            messages=llm_messages,
        )
        response_time_ms = int((time.perf_counter() - started_at) * 1000)

        user_row = connection.execute(
            """
            INSERT INTO messages (conversation_id, role, content)
            VALUES (?, ?, ?)
            RETURNING id, conversation_id, role, content, created_at
            """,
            (conversation_id, MessageRole.user.value, payload.content.strip()),
        ).fetchone()
        assistant_row = connection.execute(
            """
            INSERT INTO messages (conversation_id, role, content)
            VALUES (?, ?, ?)
            RETURNING id, conversation_id, role, content, created_at
            """,
            (conversation_id, MessageRole.assistant.value, answer),
        ).fetchone()
        connection.execute(
            "UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (conversation_id,),
        )
        trace_id = _create_chat_trace(
            connection=connection,
            conversation_id=conversation_id,
            user_message_id=user_row["id"],
            assistant_message_id=assistant_row["id"],
            runtime_row=runtime,
            user_input=payload.content.strip(),
            llm_messages=llm_messages,
            citations=citations,
            response_time_ms=response_time_ms,
            fallback_used=False,
        )

    return ChatReplyResult(
        user_message=MessageRecord(**dict(user_row)),
        assistant_message=MessageRecord(**dict(assistant_row)),
        citations=citations,
        trace_id=trace_id,
    )


def regenerate_last_reply(user_id: int, conversation_id: int) -> ChatReplyRegenerateResult:
    with get_connection() as connection:
        runtime = _get_conversation_runtime(connection, user_id, conversation_id)

        last_user_row = connection.execute(
            """
            SELECT id, conversation_id, role, content, created_at
            FROM messages
            WHERE conversation_id = ? AND role = ?
            ORDER BY id DESC
            LIMIT 1
            """,
            (conversation_id, MessageRole.user.value),
        ).fetchone()
        if last_user_row is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No user message available to regenerate.",
            )

        last_assistant_row = connection.execute(
            """
            SELECT id
            FROM messages
            WHERE conversation_id = ? AND role = ?
            ORDER BY id DESC
            LIMIT 1
            """,
            (conversation_id, MessageRole.assistant.value),
        ).fetchone()
        if last_assistant_row is not None:
            connection.execute("DELETE FROM messages WHERE id = ?", (last_assistant_row["id"],))

        citations: list[CitationChunk] = []
        if bool(runtime["retrieval_enabled"]):
            citations = _retrieve_citation_chunks(
                connection=connection,
                conversation_id=conversation_id,
                question=last_user_row["content"].strip(),
                allow_note_chunks=bool(runtime["allow_note_chunks"]),
                top_k=int(runtime["top_k"]),
            )

        if bool(runtime["retrieval_enabled"]) and not citations and not bool(runtime["fallback_to_general"]):
            assistant_row = connection.execute(
                """
                INSERT INTO messages (conversation_id, role, content)
                VALUES (?, ?, ?)
                RETURNING id, conversation_id, role, content, created_at
                """,
                (
                    conversation_id,
                    MessageRole.assistant.value,
                    "当前没有检索到可用的知识库依据，且该应用未开启泛化回答。请换个问题，或检查关联知识库内容。",
                ),
            ).fetchone()
            connection.execute(
                "UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                (conversation_id,),
            )
            trace_id = _create_chat_trace(
                connection=connection,
                conversation_id=conversation_id,
                user_message_id=last_user_row["id"],
                assistant_message_id=assistant_row["id"],
                runtime_row=runtime,
                user_input=last_user_row["content"].strip(),
                llm_messages=[],
                citations=[],
                response_time_ms=0,
                fallback_used=True,
            )
            return ChatReplyRegenerateResult(
                assistant_message=MessageRecord(**dict(assistant_row)),
                citations=[],
                trace_id=trace_id,
            )

        history = _load_recent_messages(connection, conversation_id)
        history_without_latest_user = [item for item in history if item.id != last_user_row["id"]]
        api_key = _resolve_api_key(runtime["chat_provider"], runtime["api_key"])
        llm_messages = _build_chat_messages(
            runtime,
            history_without_latest_user,
            citations,
            last_user_row["content"].strip(),
        )
        started_at = time.perf_counter()
        answer = _generate_chat_completion(
            provider=runtime["chat_provider"],
            model=runtime["chat_model"],
            api_key=api_key,
            temperature=float(runtime["temperature"]),
            max_tokens=int(runtime["max_tokens"]),
            messages=llm_messages,
        )
        response_time_ms = int((time.perf_counter() - started_at) * 1000)

        assistant_row = connection.execute(
            """
            INSERT INTO messages (conversation_id, role, content)
            VALUES (?, ?, ?)
            RETURNING id, conversation_id, role, content, created_at
            """,
            (conversation_id, MessageRole.assistant.value, answer),
        ).fetchone()
        connection.execute(
            "UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (conversation_id,),
        )
        trace_id = _create_chat_trace(
            connection=connection,
            conversation_id=conversation_id,
            user_message_id=last_user_row["id"],
            assistant_message_id=assistant_row["id"],
            runtime_row=runtime,
            user_input=last_user_row["content"].strip(),
            llm_messages=llm_messages,
            citations=citations,
            response_time_ms=response_time_ms,
            fallback_used=False,
        )

    return ChatReplyRegenerateResult(
        assistant_message=MessageRecord(**dict(assistant_row)),
        citations=citations,
        trace_id=trace_id,
    )
