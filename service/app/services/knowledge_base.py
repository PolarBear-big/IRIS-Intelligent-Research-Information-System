from __future__ import annotations

import json
import sqlite3
import re
from collections import Counter, defaultdict

from fastapi import HTTPException, status

from app.core.database import get_connection
from app.domain.knowledge_base import (
    ChunkRecord,
    ChunkLabel,
    ChunkUpdate,
    ChunkingOptions,
    DocumentCreate,
    DocumentDetail,
    DocumentSettingsUpdate,
    DocumentStatus,
    DocumentSummary,
    DocumentUpdate,
    GraphCloneStrategy,
    GraphEdge,
    GraphNode,
    GraphResearchDirection,
    GraphResearchDirectionList,
    GraphMetricItem,
    GraphTopicClonePreview,
    GraphTopicCloneResult,
    GraphTopicDocumentPackage,
    GraphTopicDocumentSummary,
    KnowledgeGraphSnapshot,
    LibraryCreate,
    LibraryDetail,
    LibrarySummary,
    LibraryUpdate,
    PublicGraphAnalytics,
    SourceFormat,
)
from app.services.chunking import chunk_parsed_chunks, chunk_text
from app.services.document_ingest import ParsedChunk, ParsedDocument
from app.services.embedding import embed_texts
from app.services.vector_store import (
    delete_chunk_vector,
    delete_document_vectors,
    delete_library_vector_index,
    upsert_chunk_vectors,
)


STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "been", "being", "by", "can", "could",
    "did", "do", "does", "for", "from", "had", "has", "have", "if", "in", "into", "is",
    "it", "its", "may", "might", "of", "on", "or", "our", "should", "than", "that", "the",
    "their", "them", "there", "these", "they", "this", "those", "to", "was", "were", "which",
    "while", "will", "with", "within", "would",
    "above", "after", "again", "against", "all", "also", "among", "any", "around", "because",
    "before", "below", "between", "both", "during", "each", "few", "more", "most", "other",
    "over", "same", "some", "such", "than", "then", "through", "under", "until", "very",
    "we", "you", "your", "via",
    "using", "used", "based", "new", "novel", "proposed", "use", "show", "shows", "shown",
    "result", "results", "paper", "papers", "study", "studies", "approach", "approaches",
    "system", "systems", "model", "models", "analysis", "research", "researches", "data",
    "dataset", "datasets", "task", "tasks", "method", "methods", "performance", "experiment",
    "experiments", "evaluation", "framework", "frameworks", "problem", "problems", "application",
    "applications", "different", "effective", "effectively", "important", "however",
    "通过", "一种", "一些", "已经", "为了", "以及", "其中", "方法", "模型", "研究", "结果", "系统",
    "问题", "进行", "本文", "可以", "这个", "那个", "这些", "我们", "他们", "基于", "使用", "提出",
    "实验", "性能", "数据", "任务", "应用", "分析",
}

GRAPH_TOPIC_EMBEDDING_MODEL = "bge-m3"
GRAPH_TOPIC_CANDIDATE_LIMIT = 80
GRAPH_TOPIC_NODE_LIMIT = 24
GRAPH_TOPIC_EDGE_LIMIT = 48
GRAPH_TOPIC_SIMILARITY_THRESHOLD = 0.84
GRAPH_CACHE_KEY_SNAPSHOT = "public_graph_snapshot"
GRAPH_CACHE_KEY_DIRECTIONS = "public_graph_directions"
GRAPH_CACHE_KEY_ANALYTICS = "public_graph_analytics"


def _normalize_keyword(token: str) -> str:
    normalized = token.strip("-_ ").lower()
    normalized = re.sub(r"^[^a-z\u4e00-\u9fff]+|[^a-z0-9\u4e00-\u9fff]+$", "", normalized)
    return normalized


def _is_valid_keyword(token: str) -> bool:
    if not token:
        return False
    if token in STOPWORDS:
        return False
    if re.fullmatch(r"\d+", token):
        return False
    if re.fullmatch(r"[a-z]", token):
        return False
    if re.fullmatch(r"[a-z]{2}", token):
        return False
    if token.startswith(("fig", "table", "section", "appendix")):
        return False
    if re.fullmatch(r"[a-z0-9\-]+", token):
        if len(token) < 3:
            return False
        if token.count("-") > 2:
            return False
    return True


def _extract_keywords(text: str) -> list[str]:
    english_tokens = [
        _normalize_keyword(token)
        for token in re.findall(r"[A-Za-z][A-Za-z0-9\-]{2,}", text)
    ]
    chinese_tokens = [
        _normalize_keyword(token)
        for token in re.findall(r"[\u4e00-\u9fff]{2,8}", text)
    ]

    filtered_english = [token for token in english_tokens if _is_valid_keyword(token)]
    filtered_chinese = [token for token in chinese_tokens if _is_valid_keyword(token)]

    phrase_counter: Counter[str] = Counter()
    for window_size in (3, 2):
        for index in range(len(filtered_english) - window_size + 1):
            phrase = " ".join(filtered_english[index : index + window_size])
            if any(part in STOPWORDS for part in phrase.split()):
                continue
            phrase_counter[phrase] += 1

    token_counter: Counter[str] = Counter(filtered_english + filtered_chinese)
    ranked_keywords: list[str] = []

    for phrase, count in phrase_counter.most_common():
        if count < 2 and len(phrase.split()) == 3:
            continue
        ranked_keywords.append(phrase)

    for token, count in token_counter.most_common():
        if count < 2 and re.fullmatch(r"[a-z0-9\-]+", token) and len(token) <= 4:
            continue
        ranked_keywords.append(token)

    deduplicated: list[str] = []
    seen: set[str] = set()
    for keyword in ranked_keywords:
        if keyword in seen:
            continue
        if any(keyword in existing for existing in deduplicated if " " in existing):
            continue
        seen.add(keyword)
        deduplicated.append(keyword)

    return deduplicated[:12]


def _cosine_similarity(left: list[float], right: list[float]) -> float:
    return sum(lhs * rhs for lhs, rhs in zip(left, right))


def _cluster_graph_keywords(
    keyword_counter: Counter[str],
    keyword_documents: defaultdict[str, set[int]],
    keyword_libraries: defaultdict[str, set[int]],
    edge_counter: Counter[tuple[str, str]],
) -> tuple[Counter[str], defaultdict[str, set[int]], defaultdict[str, set[int]], Counter[tuple[str, str]]]:
    candidate_keywords = [
        keyword
        for keyword, _ in keyword_counter.most_common(GRAPH_TOPIC_CANDIDATE_LIMIT)
    ]
    if len(candidate_keywords) < 2:
        return keyword_counter, keyword_documents, keyword_libraries, edge_counter

    try:
        vectors = embed_texts(GRAPH_TOPIC_EMBEDDING_MODEL, candidate_keywords)
    except Exception:
        return keyword_counter, keyword_documents, keyword_libraries, edge_counter

    cluster_representatives: list[str] = []
    cluster_vectors: list[list[float]] = []
    keyword_alias_map: dict[str, str] = {}

    for keyword, vector in zip(candidate_keywords, vectors):
        best_match_index = -1
        best_similarity = -1.0

        for index, existing_vector in enumerate(cluster_vectors):
            similarity = _cosine_similarity(vector, existing_vector)
            if similarity > best_similarity:
                best_similarity = similarity
                best_match_index = index

        if best_match_index >= 0 and best_similarity >= GRAPH_TOPIC_SIMILARITY_THRESHOLD:
            keyword_alias_map[keyword] = cluster_representatives[best_match_index]
            continue

        cluster_representatives.append(keyword)
        cluster_vectors.append(vector)
        keyword_alias_map[keyword] = keyword

    merged_counter: Counter[str] = Counter()
    merged_documents: defaultdict[str, set[int]] = defaultdict(set)
    merged_libraries: defaultdict[str, set[int]] = defaultdict(set)
    merged_edges: Counter[tuple[str, str]] = Counter()

    for keyword, count in keyword_counter.items():
        canonical = keyword_alias_map.get(keyword, keyword)
        merged_counter[canonical] += count
        merged_documents[canonical].update(keyword_documents[keyword])
        merged_libraries[canonical].update(keyword_libraries[keyword])

    for (source, target), weight in edge_counter.items():
        canonical_source = keyword_alias_map.get(source, source)
        canonical_target = keyword_alias_map.get(target, target)
        if canonical_source == canonical_target:
            continue
        merged_edges[tuple(sorted((canonical_source, canonical_target)))] += weight

    return merged_counter, merged_documents, merged_libraries, merged_edges


def _load_graph_cache(connection: sqlite3.Connection, cache_key: str):
    row = connection.execute(
        "SELECT payload_json FROM graph_cache WHERE cache_key = ?",
        (cache_key,),
    ).fetchone()
    if row is None:
        return None
    return json.loads(row["payload_json"])


def _save_graph_cache(connection: sqlite3.Connection, cache_key: str, payload: dict | list) -> None:
    connection.execute(
        """
        INSERT INTO graph_cache (cache_key, payload_json, updated_at)
        VALUES (?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(cache_key) DO UPDATE SET
            payload_json = excluded.payload_json,
            updated_at = CURRENT_TIMESTAMP
        """,
        (cache_key, json.dumps(payload, ensure_ascii=False)),
    )


def _invalidate_public_graph_cache(connection: sqlite3.Connection) -> None:
    connection.execute(
        "DELETE FROM graph_cache WHERE cache_key IN (?, ?, ?)",
        (
            GRAPH_CACHE_KEY_SNAPSHOT,
            GRAPH_CACHE_KEY_DIRECTIONS,
            GRAPH_CACHE_KEY_ANALYTICS,
        ),
    )


def _library_is_public(connection: sqlite3.Connection, library_id: int) -> bool:
    row = connection.execute(
        "SELECT is_public FROM libraries WHERE id = ?",
        (library_id,),
    ).fetchone()
    return bool(row and row["is_public"])


def _build_chunk_records(
    connection: sqlite3.Connection,
    document_id: int,
    label: ChunkLabel,
    chunks: list[ParsedChunk],
) -> list[ChunkRecord]:
    chunk_records: list[ChunkRecord] = []
    for index, chunk in enumerate(chunks):
        chunk_row = connection.execute(
            """
            INSERT INTO chunks (document_id, chunk_index, label, page_number, content)
            VALUES (?, ?, ?, ?, ?)
            RETURNING id, chunk_index, label, page_number, content, created_at
            """,
            (document_id, index, label.value, chunk.page_number, chunk.content),
        ).fetchone()
        chunk_records.append(ChunkRecord(**dict(chunk_row)))
    return chunk_records


def _index_chunk_records(
    connection: sqlite3.Connection,
    library_id: int,
    document_id: int,
    model_name: str,
    chunk_records: list[ChunkRecord],
) -> None:
    if not chunk_records:
        return

    try:
        vectors = embed_texts(model_name, [chunk.content for chunk in chunk_records])
        upsert_chunk_vectors(
            connection=connection,
            library_id=library_id,
            document_id=document_id,
            chunk_ids=[chunk.id for chunk in chunk_records],
            model_name=model_name,
            vectors=vectors,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Chunk embedding/indexing failed: {exc}",
        ) from exc


def _rebuild_document_content(connection: sqlite3.Connection, document_id: int) -> str:
    rows = connection.execute(
        """
        SELECT content
        FROM chunks
        WHERE document_id = ?
        ORDER BY chunk_index ASC
        """,
        (document_id,),
    ).fetchall()
    return "\n\n".join(row["content"] for row in rows)


def _get_owned_library_row(
    connection: sqlite3.Connection,
    user_id: int,
    library_id: int,
) -> sqlite3.Row:
    row = connection.execute(
        """
        SELECT id, owner_user_id, index_model
        FROM libraries
        WHERE id = ? AND owner_user_id = ?
        """,
        (library_id, user_id),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Library not found.")
    return row


def list_libraries(user_id: int) -> list[LibrarySummary]:
    query = """
        SELECT
            l.id,
            l.name,
            l.description,
            l.index_model,
            l.is_public,
            l.created_at,
            COUNT(DISTINCT d.id) AS document_count,
            COUNT(c.id) AS chunk_count
        FROM libraries l
        LEFT JOIN documents d ON d.library_id = l.id
        LEFT JOIN chunks c ON c.document_id = d.id
        WHERE l.owner_user_id = ?
        GROUP BY l.id
        ORDER BY l.created_at DESC, l.id DESC
    """
    with get_connection() as connection:
        rows = connection.execute(query, (user_id,)).fetchall()
    return [LibrarySummary(**dict(row)) for row in rows]


def build_public_knowledge_graph() -> KnowledgeGraphSnapshot:
    with get_connection() as connection:
        cached_payload = _load_graph_cache(connection, GRAPH_CACHE_KEY_SNAPSHOT)
        if cached_payload is not None:
            return KnowledgeGraphSnapshot(**cached_payload)

    snapshot: KnowledgeGraphSnapshot
    with get_connection() as connection:
        rows = connection.execute(
            """
            SELECT
                c.content,
                d.id AS document_id,
                l.id AS library_id
            FROM chunks c
            JOIN documents d ON d.id = c.document_id
            JOIN libraries l ON l.id = d.library_id
            WHERE d.source_type = ? AND d.is_enabled = 1 AND l.is_public = 1
            ORDER BY c.id DESC
            LIMIT 1200
            """,
            (ChunkLabel.source.value,),
        ).fetchall()

    keyword_counter: Counter[str] = Counter()
    keyword_documents: defaultdict[str, set[int]] = defaultdict(set)
    keyword_libraries: defaultdict[str, set[int]] = defaultdict(set)
    edge_counter: Counter[tuple[str, str]] = Counter()

    for row in rows:
        keywords = _extract_keywords(row["content"])
        unique_keywords = list(dict.fromkeys(keywords))[:8]
        for keyword in unique_keywords:
            keyword_counter[keyword] += 1
            keyword_documents[keyword].add(row["document_id"])
            keyword_libraries[keyword].add(row["library_id"])
        for index, source in enumerate(unique_keywords):
            for target in unique_keywords[index + 1 :]:
                if source == target:
                    continue
                edge = tuple(sorted((source, target)))
                edge_counter[edge] += 1

    keyword_counter, keyword_documents, keyword_libraries, edge_counter = _cluster_graph_keywords(
        keyword_counter,
        keyword_documents,
        keyword_libraries,
        edge_counter,
    )

    top_keywords = {
        keyword
        for keyword, _ in keyword_counter.most_common(GRAPH_TOPIC_NODE_LIMIT)
    }
    nodes = [
        GraphNode(
            id=keyword,
            label=keyword,
            weight=count,
            document_count=len(keyword_documents[keyword]),
            library_count=len(keyword_libraries[keyword]),
        )
        for keyword, count in keyword_counter.most_common(GRAPH_TOPIC_NODE_LIMIT)
    ]
    edges = [
        GraphEdge(source=source, target=target, weight=weight)
        for (source, target), weight in edge_counter.most_common(GRAPH_TOPIC_EDGE_LIMIT)
        if source in top_keywords and target in top_keywords and weight >= 2
    ]
    snapshot = KnowledgeGraphSnapshot(nodes=nodes, edges=edges)

    with get_connection() as connection:
        _save_graph_cache(connection, GRAPH_CACHE_KEY_SNAPSHOT, snapshot.model_dump())

    return snapshot


def list_public_research_directions() -> GraphResearchDirectionList:
    with get_connection() as connection:
        cached_payload = _load_graph_cache(connection, GRAPH_CACHE_KEY_DIRECTIONS)
        if cached_payload is not None:
            return GraphResearchDirectionList(**cached_payload)

    snapshot = build_public_knowledge_graph()
    node_map = {node.id: node for node in snapshot.nodes}
    items: list[GraphResearchDirection] = []

    for edge in snapshot.edges:
        source = node_map.get(edge.source)
        target = node_map.get(edge.target)
        if source is None or target is None:
            continue

        primary_topic = source if source.weight >= target.weight else target
        secondary_topic = target if primary_topic.id == source.id else source
        supporting_document_count = len({source.document_count, target.document_count}) and (
            source.document_count + target.document_count
        )
        supporting_library_count = max(source.library_count, target.library_count)
        package_document_count = max(source.document_count, target.document_count)
        reason = (
            f"{primary_topic.label} 与 {secondary_topic.label} 在公共文献中高频共现，"
            f"适合从交叉问题、方法迁移或应用扩展切入。"
        )
        items.append(
            GraphResearchDirection(
                id=f"{primary_topic.id}__{secondary_topic.id}",
                title=f"{primary_topic.label} x {secondary_topic.label}",
                summary=(
                    f"围绕 {primary_topic.label} 与 {secondary_topic.label} 的交叉点，"
                    "优先阅读基础综述、方法论文和近年的应用验证文献。"
                ),
                topic_ids=[primary_topic.id, secondary_topic.id],
                primary_topic_id=primary_topic.id,
                supporting_document_count=supporting_document_count,
                supporting_library_count=supporting_library_count,
                recommended_reason=reason,
                package_document_count=package_document_count,
            )
        )

    items.sort(
        key=lambda item: (
            item.supporting_document_count,
            item.supporting_library_count,
            item.package_document_count,
        ),
        reverse=True,
    )
    result = GraphResearchDirectionList(items=items[:5])
    with get_connection() as connection:
        _save_graph_cache(connection, GRAPH_CACHE_KEY_DIRECTIONS, result.model_dump())
    return result


def get_public_graph_analytics() -> PublicGraphAnalytics:
    with get_connection() as connection:
        cached_payload = _load_graph_cache(connection, GRAPH_CACHE_KEY_ANALYTICS)
        if cached_payload is not None:
            return PublicGraphAnalytics(**cached_payload)

    snapshot = build_public_knowledge_graph()
    with get_connection() as connection:
        summary_row = connection.execute(
            """
            SELECT
                COUNT(DISTINCT d.id) AS total_source_documents,
                COUNT(c.id) AS total_source_chunks,
                COUNT(DISTINCT l.id) AS active_library_count
            FROM documents d
            JOIN libraries l ON l.id = d.library_id
            LEFT JOIN chunks c ON c.document_id = d.id
            WHERE d.source_type = ? AND d.is_enabled = 1 AND l.is_public = 1
            """,
            (ChunkLabel.source.value,),
        ).fetchone()

        library_rows = connection.execute(
            """
            SELECT
                l.name AS label,
                COUNT(DISTINCT d.id) AS value
            FROM libraries l
            JOIN documents d ON d.library_id = l.id
            WHERE d.source_type = ? AND d.is_enabled = 1 AND l.is_public = 1
            GROUP BY l.id
            ORDER BY value DESC, l.id DESC
            LIMIT 6
            """,
            (ChunkLabel.source.value,),
        ).fetchall()

    topic_distribution = [
        GraphMetricItem(label=node.label, value=node.document_count) for node in snapshot.nodes[:8]
    ]
    library_contributions = [GraphMetricItem(**dict(row)) for row in library_rows]

    result = PublicGraphAnalytics(
        total_source_documents=summary_row["total_source_documents"] or 0,
        total_source_chunks=summary_row["total_source_chunks"] or 0,
        active_library_count=summary_row["active_library_count"] or 0,
        topic_distribution=topic_distribution,
        library_contributions=library_contributions,
    )
    with get_connection() as connection:
        _save_graph_cache(connection, GRAPH_CACHE_KEY_ANALYTICS, result.model_dump())
    return result


def list_public_topic_documents(topic_id: str) -> GraphTopicDocumentPackage:
    normalized_topic = topic_id.strip().lower()
    if not normalized_topic:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Topic id is required.")

    like_pattern = f"%{normalized_topic}%"
    with get_connection() as connection:
        rows = connection.execute(
            """
            SELECT
                d.id AS document_id,
                d.library_id,
                l.name AS library_name,
                d.title,
                d.created_at,
                COUNT(DISTINCT c_all.id) AS chunk_count,
                COUNT(DISTINCT c_match.id) AS matched_chunk_count,
                MIN(c_match.content) AS preview
            FROM documents d
            JOIN libraries l ON l.id = d.library_id
            JOIN chunks c_match ON c_match.document_id = d.id
            LEFT JOIN chunks c_all ON c_all.document_id = d.id
            WHERE d.source_type = ?
                AND d.is_enabled = 1
                AND l.is_public = 1
                AND LOWER(c_match.content) LIKE ?
            GROUP BY d.id
            ORDER BY matched_chunk_count DESC, chunk_count DESC, d.created_at DESC, d.id DESC
            LIMIT 24
            """,
            (ChunkLabel.source.value, like_pattern),
        ).fetchall()

    documents = [
        GraphTopicDocumentSummary(
            document_id=row["document_id"],
            library_id=row["library_id"],
            library_name=row["library_name"],
            title=row["title"],
            chunk_count=row["chunk_count"],
            matched_chunk_count=row["matched_chunk_count"],
            created_at=row["created_at"],
            preview=(row["preview"] or "")[:220],
        )
        for row in rows
    ]
    total_chunk_count = sum(item.chunk_count for item in documents)
    duplicate_titles: set[str] = set()
    with get_connection() as connection:
        title_rows = connection.execute(
            """
            SELECT title
            FROM documents
            GROUP BY title
            HAVING COUNT(DISTINCT library_id) >= 2
            """
        ).fetchall()
        duplicate_titles = {row["title"] for row in title_rows}

    marked_documents = [
        item.model_copy(update={"duplicate_in_target": item.title in duplicate_titles})
        for item in documents
    ]
    return GraphTopicDocumentPackage(
        topic_id=normalized_topic,
        topic_label=normalized_topic,
        document_count=len(marked_documents),
        total_chunk_count=total_chunk_count,
        duplicate_count=sum(1 for item in marked_documents if item.duplicate_in_target),
        documents=marked_documents,
    )


def _resolve_cloned_document_title(
    connection: sqlite3.Connection,
    library_id: int,
    source_title: str,
) -> str:
    candidate = f"{source_title}-克隆"
    suffix = 2
    while (
        connection.execute(
            "SELECT 1 FROM documents WHERE library_id = ? AND title = ? LIMIT 1",
            (library_id, candidate),
        ).fetchone()
        is not None
    ):
        candidate = f"{source_title}-克隆-{suffix}"
        suffix += 1
    return candidate


def clone_public_topic_documents(
    user_id: int,
    topic_id: str,
    target_library_id: int,
    document_ids: list[int] | None = None,
    strategy: GraphCloneStrategy = GraphCloneStrategy.skip,
) -> GraphTopicCloneResult:
    normalized_topic = topic_id.strip().lower()
    if not normalized_topic:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Topic id is required.")

    like_pattern = f"%{normalized_topic}%"
    selected_document_ids = {item for item in (document_ids or []) if item > 0}
    with get_connection() as connection:
        library_row = connection.execute(
            "SELECT id, index_model FROM libraries WHERE id = ? AND owner_user_id = ?",
            (target_library_id, user_id),
        ).fetchone()
        if library_row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Library not found.")

        document_rows = connection.execute(
            """
            SELECT DISTINCT
                d.id,
                d.title,
                d.content,
                d.source_type,
                d.source_format
            FROM documents d
            JOIN chunks c ON c.document_id = d.id
            JOIN libraries l ON l.id = d.library_id
            WHERE d.source_type = ?
                AND d.is_enabled = 1
                AND l.is_public = 1
                AND LOWER(c.content) LIKE ?
            ORDER BY d.id DESC
            LIMIT 24
            """,
            (ChunkLabel.source.value, like_pattern),
        ).fetchall()

        document_payloads = []
        for document_row in document_rows:
            if selected_document_ids and document_row["id"] not in selected_document_ids:
                continue
            chunk_rows = connection.execute(
                """
                SELECT content, page_number
                FROM chunks
                WHERE document_id = ?
                ORDER BY chunk_index ASC
                """,
                (document_row["id"],),
            ).fetchall()
            document_payloads.append((document_row, chunk_rows))

        if not document_payloads:
            return GraphTopicCloneResult(
                topic_id=normalized_topic,
                library_id=target_library_id,
                cloned_document_count=0,
                cloned_chunk_count=0,
                skipped_document_count=0,
                duplicate_document_count=0,
            )

        cloned_document_count = 0
        cloned_chunk_count = 0
        skipped_document_count = 0
        duplicate_document_count = 0

    for document_row, chunk_rows in document_payloads:
        with get_connection() as connection:
            if not chunk_rows:
                skipped_document_count += 1
                continue

            duplicated_row = connection.execute(
                "SELECT 1 FROM documents WHERE library_id = ? AND title = ? LIMIT 1",
                (target_library_id, document_row["title"]),
            ).fetchone()
            if duplicated_row is not None:
                duplicate_document_count += 1
                if strategy == GraphCloneStrategy.skip:
                    skipped_document_count += 1
                    continue

            parsed_document = ParsedDocument(
                title=(
                    _resolve_cloned_document_title(connection, target_library_id, document_row["title"])
                    if duplicated_row is not None
                    else document_row["title"]
                ),
                content=document_row["content"],
                chunks=[
                    ParsedChunk(content=row["content"], page_number=row["page_number"])
                    for row in chunk_rows
                ],
            )
            cloned_document = create_parsed_document(
                user_id,
                target_library_id,
                ChunkLabel(document_row["source_type"]),
                SourceFormat(document_row["source_format"]),
                parsed_document,
                chunking_options=None,
            )
            cloned_document_count += 1
            cloned_chunk_count += cloned_document.chunk_count

    return GraphTopicCloneResult(
        topic_id=normalized_topic,
        library_id=target_library_id,
        cloned_document_count=cloned_document_count,
        cloned_chunk_count=cloned_chunk_count,
        skipped_document_count=skipped_document_count,
        duplicate_document_count=duplicate_document_count,
    )


def preview_public_topic_clone(
    user_id: int,
    topic_id: str,
    target_library_id: int,
    document_ids: list[int] | None = None,
    strategy: GraphCloneStrategy = GraphCloneStrategy.skip,
) -> GraphTopicClonePreview:
    normalized_topic = topic_id.strip().lower()
    if not normalized_topic:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Topic id is required.")

    like_pattern = f"%{normalized_topic}%"
    selected_document_ids = {item for item in (document_ids or []) if item > 0}

    with get_connection() as connection:
        library_row = connection.execute(
            "SELECT id FROM libraries WHERE id = ? AND owner_user_id = ?",
            (target_library_id, user_id),
        ).fetchone()
        if library_row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Library not found.")

        document_rows = connection.execute(
            """
            SELECT DISTINCT
                d.id,
                d.title
            FROM documents d
            JOIN chunks c ON c.document_id = d.id
            JOIN libraries l ON l.id = d.library_id
            WHERE d.source_type = ?
                AND d.is_enabled = 1
                AND l.is_public = 1
                AND LOWER(c.content) LIKE ?
            ORDER BY d.id DESC
            LIMIT 24
            """,
            (ChunkLabel.source.value, like_pattern),
        ).fetchall()

        selected_rows = [
            row for row in document_rows if not selected_document_ids or row["id"] in selected_document_ids
        ]
        duplicate_document_count = 0
        skipped_document_count = 0
        estimated_new_document_count = 0
        estimated_new_chunk_count = 0

        for row in selected_rows:
            duplicated_row = connection.execute(
                "SELECT 1 FROM documents WHERE library_id = ? AND title = ? LIMIT 1",
                (target_library_id, row["title"]),
            ).fetchone()
            if duplicated_row is not None:
                duplicate_document_count += 1
                if strategy == GraphCloneStrategy.skip:
                    skipped_document_count += 1
                    continue

            chunk_count_row = connection.execute(
                "SELECT COUNT(*) AS chunk_count FROM chunks WHERE document_id = ?",
                (row["id"],),
            ).fetchone()
            estimated_new_document_count += 1
            estimated_new_chunk_count += chunk_count_row["chunk_count"]

    return GraphTopicClonePreview(
        topic_id=normalized_topic,
        library_id=target_library_id,
        selected_document_count=len(selected_rows),
        estimated_new_document_count=estimated_new_document_count,
        estimated_new_chunk_count=estimated_new_chunk_count,
        duplicate_document_count=duplicate_document_count,
        skipped_document_count=skipped_document_count,
    )


def create_library(user_id: int, payload: LibraryCreate) -> LibrarySummary:
    try:
        with get_connection() as connection:
            row = connection.execute(
                """
                INSERT INTO libraries (owner_user_id, name, description, index_model, is_public)
                VALUES (?, ?, ?, ?, ?)
                RETURNING id, name, description, index_model, is_public, created_at
                """,
                (
                    user_id,
                    payload.name.strip(),
                    payload.description.strip(),
                    payload.index_model.strip(),
                    1 if payload.is_public else 0,
                ),
            ).fetchone()
            if payload.is_public:
                _invalidate_public_graph_cache(connection)
    except sqlite3.IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Library '{payload.name}' already exists.",
        ) from exc

    return LibrarySummary(**dict(row), document_count=0, chunk_count=0)


def get_library(user_id: int, library_id: int) -> LibraryDetail:
    with get_connection() as connection:
        library_row = connection.execute(
            """
            SELECT
                l.id,
                l.name,
                l.description,
                l.index_model,
                l.is_public,
                l.created_at,
                COUNT(DISTINCT d.id) AS document_count,
                COUNT(c.id) AS chunk_count
            FROM libraries l
            LEFT JOIN documents d ON d.library_id = l.id
            LEFT JOIN chunks c ON c.document_id = d.id
            WHERE l.id = ? AND l.owner_user_id = ?
            GROUP BY l.id
            """,
            (library_id, user_id),
        ).fetchone()
        if library_row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Library not found.")

        document_rows = connection.execute(
            """
            SELECT
                d.id,
                d.library_id,
                d.title,
                d.source_type,
                d.source_format,
                d.processing_status,
                d.processing_error,
                d.is_enabled,
                d.created_at,
                COUNT(c.id) AS chunk_count
            FROM documents d
            LEFT JOIN chunks c ON c.document_id = d.id
            WHERE d.library_id = ?
            GROUP BY d.id
            ORDER BY d.created_at DESC, d.id DESC
            """,
            (library_id,),
        ).fetchall()

    documents = [DocumentSummary(**dict(row)) for row in document_rows]
    return LibraryDetail(**dict(library_row), documents=documents)


def update_library(user_id: int, library_id: int, payload: LibraryUpdate) -> LibrarySummary:
    current_detail = get_library(user_id, library_id)
    if current_detail.index_model != payload.index_model.strip() and current_detail.document_count > 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This library already contains documents. Changing index_model requires a future re-index flow.",
        )

    try:
        with get_connection() as connection:
            previous_public = _library_is_public(connection, library_id)
            row = connection.execute(
                """
                UPDATE libraries
                SET name = ?, description = ?, index_model = ?, is_public = ?
                WHERE id = ? AND owner_user_id = ?
                RETURNING id, name, description, index_model, is_public, created_at
                """,
                (
                    payload.name.strip(),
                    payload.description.strip(),
                    payload.index_model.strip(),
                    1 if payload.is_public else 0,
                    library_id,
                    user_id,
                ),
            ).fetchone()
            if row is not None and (previous_public != payload.is_public):
                _invalidate_public_graph_cache(connection)
    except sqlite3.IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Library '{payload.name}' already exists.",
        ) from exc

    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Library not found.")

    return LibrarySummary(
        id=row["id"],
        name=row["name"],
        description=row["description"],
        index_model=row["index_model"],
        is_public=bool(row["is_public"]),
        created_at=row["created_at"],
        document_count=current_detail.document_count,
        chunk_count=current_detail.chunk_count,
    )


def delete_library(user_id: int, library_id: int) -> None:
    with get_connection() as connection:
        was_public = _library_is_public(connection, library_id)
        row = connection.execute(
            "DELETE FROM libraries WHERE id = ? AND owner_user_id = ? RETURNING id",
            (library_id, user_id),
        ).fetchone()
        if row is not None and was_public:
            _invalidate_public_graph_cache(connection)
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Library not found.")
    delete_library_vector_index(library_id)


def create_document(user_id: int, library_id: int, payload: DocumentCreate) -> DocumentDetail:
    parsed_chunks = chunk_text(payload.content, payload.chunking_options)

    with get_connection() as connection:
        library_row = _get_owned_library_row(connection, user_id, library_id)

        document_row = connection.execute(
            """
            INSERT INTO documents (
                library_id, title, source_type, source_format, processing_status,
                processing_error, is_enabled, content
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            RETURNING id, library_id, title, source_type, source_format, processing_status,
                processing_error, is_enabled, content, created_at
            """,
            (
                library_id,
                payload.title.strip(),
                payload.label.value,
                payload.source_format.value,
                DocumentStatus.completed.value,
                None,
                1,
                payload.content.strip(),
            ),
        ).fetchone()

        chunk_records = _build_chunk_records(
            connection,
            document_row["id"],
            payload.label,
            parsed_chunks,
        )
        _index_chunk_records(
            connection,
            library_id=document_row["library_id"],
            document_id=document_row["id"],
            model_name=library_row["index_model"],
            chunk_records=chunk_records,
        )
        if _library_is_public(connection, library_id) and payload.label == ChunkLabel.source:
            _invalidate_public_graph_cache(connection)

    return DocumentDetail(
        id=document_row["id"],
        library_id=document_row["library_id"],
        title=document_row["title"],
        source_type=ChunkLabel(document_row["source_type"]),
        source_format=SourceFormat(document_row["source_format"]),
        processing_status=DocumentStatus(document_row["processing_status"]),
        processing_error=document_row["processing_error"],
        is_enabled=bool(document_row["is_enabled"]),
        content=document_row["content"],
        created_at=document_row["created_at"],
        chunk_count=len(chunk_records),
        chunks=chunk_records,
    )


def update_document(user_id: int, library_id: int, document_id: int, payload: DocumentUpdate) -> DocumentDetail:
    parsed_chunks = chunk_text(payload.content, payload.chunking_options)

    with get_connection() as connection:
        _get_owned_library_row(connection, user_id, library_id)
        previous_row = connection.execute(
            """
            SELECT source_type
            FROM documents
            WHERE id = ? AND library_id = ?
            """,
            (document_id, library_id),
        ).fetchone()
        document_row = connection.execute(
            """
            UPDATE documents
            SET title = ?, source_type = ?, source_format = ?, content = ?
            WHERE id = ? AND library_id = ?
            RETURNING id, library_id, title, source_type, source_format, processing_status,
                processing_error, is_enabled, content, created_at
            """,
            (
                payload.title.strip(),
                payload.label.value,
                payload.source_format.value,
                payload.content.strip(),
                document_id,
                library_id,
            ),
        ).fetchone()
        if document_row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")

        library_row = _get_owned_library_row(connection, user_id, library_id)

        delete_document_vectors(connection, library_id, document_id)
        connection.execute("DELETE FROM chunks WHERE document_id = ?", (document_id,))

        chunk_records = _build_chunk_records(
            connection,
            document_id,
            payload.label,
            parsed_chunks,
        )
        _index_chunk_records(
            connection,
            library_id=library_id,
            document_id=document_id,
            model_name=library_row["index_model"],
            chunk_records=chunk_records,
        )
        if _library_is_public(connection, library_id):
            previous_source_type = previous_row["source_type"] if previous_row is not None else None
            if previous_source_type == ChunkLabel.source.value or payload.label == ChunkLabel.source:
                _invalidate_public_graph_cache(connection)

    return DocumentDetail(
        id=document_row["id"],
        library_id=document_row["library_id"],
        title=document_row["title"],
        source_type=ChunkLabel(document_row["source_type"]),
        source_format=SourceFormat(document_row["source_format"]),
        processing_status=DocumentStatus(document_row["processing_status"]),
        processing_error=document_row["processing_error"],
        is_enabled=bool(document_row["is_enabled"]),
        content=document_row["content"],
        created_at=document_row["created_at"],
        chunk_count=len(chunk_records),
        chunks=chunk_records,
    )


def get_document(user_id: int, library_id: int, document_id: int) -> DocumentDetail:
    with get_connection() as connection:
        _get_owned_library_row(connection, user_id, library_id)
        document_row = connection.execute(
            """
            SELECT
                id,
                library_id,
                title,
                source_type,
                source_format,
                processing_status,
                processing_error,
                is_enabled,
                content,
                created_at
            FROM documents
            WHERE id = ? AND library_id = ?
            """,
            (document_id, library_id),
        ).fetchone()
        if document_row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")

        chunk_rows = connection.execute(
            """
            SELECT
                id,
                chunk_index,
                label,
                page_number,
                content,
                created_at
            FROM chunks
            WHERE document_id = ?
            ORDER BY chunk_index ASC
            """,
            (document_id,),
        ).fetchall()

    chunks = [ChunkRecord(**dict(row)) for row in chunk_rows]
    return DocumentDetail(
        id=document_row["id"],
        library_id=document_row["library_id"],
        title=document_row["title"],
        source_type=ChunkLabel(document_row["source_type"]),
        source_format=SourceFormat(document_row["source_format"]),
        processing_status=DocumentStatus(document_row["processing_status"]),
        processing_error=document_row["processing_error"],
        is_enabled=bool(document_row["is_enabled"]),
        content=document_row["content"],
        created_at=document_row["created_at"],
        chunk_count=len(chunks),
        chunks=chunks,
    )


def update_chunk(user_id: int, library_id: int, document_id: int, chunk_id: int, payload: ChunkUpdate) -> ChunkRecord:
    with get_connection() as connection:
        library_row = _get_owned_library_row(connection, user_id, library_id)

        chunk_row = connection.execute(
            """
            UPDATE chunks
            SET content = ?
            WHERE id = ? AND document_id = ?
            RETURNING id, chunk_index, label, page_number, content, created_at
            """,
            (payload.content.strip(), chunk_id, document_id),
        ).fetchone()
        if chunk_row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chunk not found.")

        content = _rebuild_document_content(connection, document_id)
        connection.execute(
            "UPDATE documents SET content = ? WHERE id = ? AND library_id = ?",
            (content, document_id, library_id),
        )

        chunk_record = ChunkRecord(**dict(chunk_row))
        _index_chunk_records(
            connection=connection,
            library_id=library_id,
            document_id=document_id,
            model_name=library_row["index_model"],
            chunk_records=[chunk_record],
        )
        document_meta = connection.execute(
            "SELECT source_type FROM documents WHERE id = ? AND library_id = ?",
            (document_id, library_id),
        ).fetchone()
        if (
            document_meta is not None
            and document_meta["source_type"] == ChunkLabel.source.value
            and _library_is_public(connection, library_id)
        ):
            _invalidate_public_graph_cache(connection)
        return chunk_record


def delete_chunk(user_id: int, library_id: int, document_id: int, chunk_id: int) -> DocumentDetail:
    with get_connection() as connection:
        _get_owned_library_row(connection, user_id, library_id)
        document_row = connection.execute(
            """
            SELECT id, library_id, title, source_type, source_format, processing_status,
                processing_error, is_enabled, content, created_at
            FROM documents
            WHERE id = ? AND library_id = ?
            """,
            (document_id, library_id),
        ).fetchone()
        if document_row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")

        row = connection.execute(
            "DELETE FROM chunks WHERE id = ? AND document_id = ? RETURNING id",
            (chunk_id, document_id),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chunk not found.")

        delete_chunk_vector(connection, library_id, chunk_id)

        remaining_rows = connection.execute(
            """
            SELECT id, chunk_index, label, page_number, content, created_at
            FROM chunks
            WHERE document_id = ?
            ORDER BY chunk_index ASC
            """,
            (document_id,),
        ).fetchall()

        for index, chunk in enumerate(remaining_rows):
            if chunk["chunk_index"] != index:
                connection.execute(
                    "UPDATE chunks SET chunk_index = ? WHERE id = ?",
                    (index, chunk["id"]),
                )

        refreshed_rows = connection.execute(
            """
            SELECT id, chunk_index, label, page_number, content, created_at
            FROM chunks
            WHERE document_id = ?
            ORDER BY chunk_index ASC
            """,
            (document_id,),
        ).fetchall()
        chunks = [ChunkRecord(**dict(item)) for item in refreshed_rows]
        content = "\n\n".join(chunk.content for chunk in chunks)
        connection.execute(
            "UPDATE documents SET content = ? WHERE id = ? AND library_id = ?",
            (content, document_id, library_id),
        )
        if (
            document_row["source_type"] == ChunkLabel.source.value
            and _library_is_public(connection, library_id)
        ):
            _invalidate_public_graph_cache(connection)

    return DocumentDetail(
        id=document_row["id"],
        library_id=document_row["library_id"],
        title=document_row["title"],
        source_type=ChunkLabel(document_row["source_type"]),
        source_format=SourceFormat(document_row["source_format"]),
        processing_status=DocumentStatus(document_row["processing_status"]),
        processing_error=document_row["processing_error"],
        is_enabled=bool(document_row["is_enabled"]),
        content=content,
        created_at=document_row["created_at"],
        chunk_count=len(chunks),
        chunks=chunks,
    )


def delete_document(user_id: int, library_id: int, document_id: int) -> None:
    with get_connection() as connection:
        _get_owned_library_row(connection, user_id, library_id)
        document_row = connection.execute(
            "SELECT source_type FROM documents WHERE id = ? AND library_id = ?",
            (document_id, library_id),
        ).fetchone()
        delete_document_vectors(connection, library_id, document_id)
        row = connection.execute(
            """
            DELETE FROM documents
            WHERE id = ? AND library_id = ?
            RETURNING id
            """,
            (document_id, library_id),
        ).fetchone()
        if (
            row is not None
            and document_row is not None
            and document_row["source_type"] == ChunkLabel.source.value
            and _library_is_public(connection, library_id)
        ):
            _invalidate_public_graph_cache(connection)
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")


def create_parsed_document(
    user_id: int,
    library_id: int,
    label: ChunkLabel,
    source_format: SourceFormat,
    parsed_document: ParsedDocument,
    chunking_options: ChunkingOptions | None = None,
) -> DocumentDetail:
    parsed_chunks = chunk_parsed_chunks(parsed_document.chunks, chunking_options)
    document_content = "\n\n".join(chunk.content for chunk in parsed_chunks) or parsed_document.content

    with get_connection() as connection:
        library_row = _get_owned_library_row(connection, user_id, library_id)

        document_row = connection.execute(
            """
            INSERT INTO documents (
                library_id, title, source_type, source_format, processing_status,
                processing_error, is_enabled, content
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            RETURNING id, library_id, title, source_type, source_format, processing_status,
                processing_error, is_enabled, content, created_at
            """,
            (
                library_id,
                parsed_document.title.strip(),
                label.value,
                source_format.value,
                DocumentStatus.completed.value,
                None,
                1,
                document_content.strip(),
            ),
        ).fetchone()

        chunk_records = _build_chunk_records(
            connection,
            document_row["id"],
            label,
            parsed_chunks,
        )
        _index_chunk_records(
            connection,
            library_id=document_row["library_id"],
            document_id=document_row["id"],
            model_name=library_row["index_model"],
            chunk_records=chunk_records,
        )
        if _library_is_public(connection, library_id) and label == ChunkLabel.source:
            _invalidate_public_graph_cache(connection)

    return DocumentDetail(
        id=document_row["id"],
        library_id=document_row["library_id"],
        title=document_row["title"],
        source_type=ChunkLabel(document_row["source_type"]),
        source_format=SourceFormat(document_row["source_format"]),
        processing_status=DocumentStatus(document_row["processing_status"]),
        processing_error=document_row["processing_error"],
        is_enabled=bool(document_row["is_enabled"]),
        content=document_row["content"],
        created_at=document_row["created_at"],
        chunk_count=len(chunk_records),
        chunks=chunk_records,
    )


def update_document_settings(
    user_id: int,
    library_id: int,
    document_id: int,
    payload: DocumentSettingsUpdate,
) -> DocumentSummary:
    with get_connection() as connection:
        _get_owned_library_row(connection, user_id, library_id)
        previous_row = connection.execute(
            "SELECT source_type, is_enabled FROM documents WHERE id = ? AND library_id = ?",
            (document_id, library_id),
        ).fetchone()
        row = connection.execute(
            """
            UPDATE documents
            SET is_enabled = ?
            WHERE id = ? AND library_id = ?
            RETURNING id, library_id, title, source_type, source_format, processing_status,
                processing_error, is_enabled, created_at
            """,
            (1 if payload.is_enabled else 0, document_id, library_id),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")

        chunk_count_row = connection.execute(
            "SELECT COUNT(*) AS chunk_count FROM chunks WHERE document_id = ?",
            (document_id,),
        ).fetchone()
        if (
            previous_row is not None
            and previous_row["source_type"] == ChunkLabel.source.value
            and previous_row["is_enabled"] != (1 if payload.is_enabled else 0)
            and _library_is_public(connection, library_id)
        ):
            _invalidate_public_graph_cache(connection)

    return DocumentSummary(**dict(row), chunk_count=chunk_count_row["chunk_count"])
