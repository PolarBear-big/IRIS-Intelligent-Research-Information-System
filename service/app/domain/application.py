from __future__ import annotations

from enum import Enum

from pydantic import BaseModel, Field

from app.domain.knowledge_base import LibrarySummary


class ApplicationStatus(str, Enum):
    draft = "draft"
    enabled = "enabled"
    disabled = "disabled"


class AgentMode(str, Enum):
    general = "general"
    paper_reading = "paper_reading"
    literature_review = "literature_review"
    format_rewrite = "format_rewrite"


class MessageRole(str, Enum):
    system = "system"
    user = "user"
    assistant = "assistant"


class ApplicationCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=500)
    agent_mode: AgentMode = AgentMode.general
    opening_message: str = Field(default="", max_length=2000)
    system_prompt: str = Field(default="", max_length=12000)
    chat_provider: str = Field(default="openai", max_length=60)
    chat_model: str = Field(default="gpt-4o-mini", max_length=120)
    api_key: str | None = Field(default=None, max_length=300)
    temperature: float = Field(default=0.2, ge=0.0, le=2.0)
    max_tokens: int = Field(default=4000, ge=256, le=32768)
    status: ApplicationStatus = ApplicationStatus.draft
    retrieval_enabled: bool = True
    allow_note_chunks: bool = False
    top_k: int = Field(default=6, ge=1, le=50)
    require_citations: bool = True
    fallback_to_general: bool = False
    library_ids: list[int] = Field(default_factory=list)


class ApplicationUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=500)
    agent_mode: AgentMode = AgentMode.general
    opening_message: str = Field(default="", max_length=2000)
    system_prompt: str = Field(default="", max_length=12000)
    chat_provider: str = Field(default="openai", max_length=60)
    chat_model: str = Field(default="gpt-4o-mini", max_length=120)
    api_key: str | None = Field(default=None, max_length=300)
    clear_api_key: bool = False
    temperature: float = Field(default=0.2, ge=0.0, le=2.0)
    max_tokens: int = Field(default=4000, ge=256, le=32768)
    status: ApplicationStatus = ApplicationStatus.draft
    retrieval_enabled: bool = True
    allow_note_chunks: bool = False
    top_k: int = Field(default=6, ge=1, le=50)
    require_citations: bool = True
    fallback_to_general: bool = False
    library_ids: list[int] = Field(default_factory=list)


class ApplicationSummary(BaseModel):
    id: int
    name: str
    description: str
    status: ApplicationStatus
    agent_mode: AgentMode
    chat_provider: str
    chat_model: str
    retrieval_enabled: bool
    library_count: int = 0
    conversation_count: int = 0
    created_at: str
    updated_at: str


class ApplicationStatusUpdate(BaseModel):
    status: ApplicationStatus


class ApplicationDetail(ApplicationSummary):
    opening_message: str
    system_prompt: str
    temperature: float
    max_tokens: int
    allow_note_chunks: bool
    top_k: int
    require_citations: bool
    fallback_to_general: bool
    has_api_key: bool
    api_key_masked: str | None = None
    libraries: list[LibrarySummary]


class ApplicationDuplicateCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class ConversationCreate(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    initial_user_message: str | None = Field(default=None, max_length=12000)


class ConversationSummary(BaseModel):
    id: int
    app_id: int
    title: str
    agent_mode: AgentMode
    chat_provider: str
    chat_model: str
    message_count: int = 0
    created_at: str
    updated_at: str


class ConversationUpdate(BaseModel):
    title: str = Field(min_length=1, max_length=200)


class MessageCreate(BaseModel):
    role: MessageRole
    content: str = Field(min_length=1, max_length=20000)


class MessageRecord(BaseModel):
    id: int
    conversation_id: int
    role: MessageRole
    content: str
    created_at: str


class CitationChunk(BaseModel):
    chunk_id: int
    library_id: int
    library_name: str
    document_id: int
    document_title: str
    page_number: int | None = None
    chunk_index: int
    content: str
    score: float


class ChatTraceLibrary(BaseModel):
    id: int
    name: str
    index_model: str


class ChatTraceChunk(BaseModel):
    chunk_id: int
    library_id: int
    library_name: str
    document_id: int
    document_title: str
    page_number: int | None = None
    chunk_index: int
    content: str
    score: float


class ChatTraceDetail(BaseModel):
    id: int
    conversation_id: int
    assistant_message_id: int
    user_message_id: int | None = None
    provider: str
    model: str
    temperature: float
    max_tokens: int
    retrieval_enabled: bool
    allow_note_chunks: bool
    top_k: int
    require_citations: bool
    fallback_to_general: bool
    fallback_used: bool
    response_time_ms: int
    user_input: str
    system_prompt_snapshot: str
    llm_messages: list[dict[str, str]] = Field(default_factory=list)
    libraries: list[ChatTraceLibrary] = Field(default_factory=list)
    citations: list[ChatTraceChunk] = Field(default_factory=list)
    created_at: str


class ChatReplyCreate(BaseModel):
    content: str = Field(min_length=1, max_length=20000)


class ChatReplyResult(BaseModel):
    user_message: MessageRecord
    assistant_message: MessageRecord
    citations: list[CitationChunk] = Field(default_factory=list)
    trace_id: int | None = None


class ChatReplyRegenerateResult(BaseModel):
    assistant_message: MessageRecord
    citations: list[CitationChunk] = Field(default_factory=list)
    trace_id: int | None = None


class ConversationDetail(ConversationSummary):
    app_name_snapshot: str
    agent_mode_snapshot: AgentMode
    opening_message_snapshot: str
    system_prompt_snapshot: str
    temperature: float
    max_tokens: int
    retrieval_enabled: bool
    allow_note_chunks: bool
    top_k: int
    require_citations: bool
    fallback_to_general: bool
    libraries: list[LibrarySummary]
    messages: list[MessageRecord]


class ChatModelOption(BaseModel):
    provider: str
    label: str
    models: list[str]


class AgentModeOption(BaseModel):
    key: AgentMode
    label: str
    description: str
    suggested_opening_message: str
    suggested_system_prompt: str
    suggested_retrieval_enabled: bool
    suggested_top_k: int
    suggested_require_citations: bool


class ModelConnectionTestRequest(BaseModel):
    chat_provider: str = Field(default="openai", max_length=60)
    chat_model: str = Field(default="gpt-4o-mini", max_length=120)
    api_key: str | None = Field(default=None, max_length=300)
    app_id: int | None = None


class ModelConnectionTestResult(BaseModel):
    ok: bool
    provider: str
    model: str
    message: str
