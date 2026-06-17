from __future__ import annotations

from enum import Enum

from pydantic import BaseModel, Field


class ChunkLabel(str, Enum):
    source = "source"
    note = "note"


class SourceFormat(str, Enum):
    manual = "manual"
    markdown = "markdown"
    pdf = "pdf"


class DocumentStatus(str, Enum):
    processing = "processing"
    completed = "completed"
    failed = "failed"


class ChunkingStrategy(str, Enum):
    fixed_size = "fixed_size"
    recursive = "recursive"
    semantic = "semantic"


class GraphCloneStrategy(str, Enum):
    skip = "skip"
    duplicate = "duplicate"


class ChunkingOptions(BaseModel):
    strategy: ChunkingStrategy = ChunkingStrategy.recursive
    max_chunk_size: int = Field(default=1200, ge=200, le=6000)
    chunk_overlap: int = Field(default=120, ge=0, le=1000)
    min_chunk_length: int = Field(default=200, ge=0, le=4000)
    separators: list[str] = Field(
        default_factory=lambda: ["\n\n", "\n", "。", "！", "？", ". ", " "]
    )
    sentence_window_size: int = Field(default=6, ge=1, le=20)


class ChunkingFieldDescriptor(BaseModel):
    key: str
    label: str
    input_type: str
    help_text: str
    min_value: int | None = None
    max_value: int | None = None
    step: int | None = None
    placeholder: str | None = None
    default_value: int | str | None = None


class LibraryCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=500)
    index_model: str = Field(default="bge-m3", max_length=120)
    is_public: bool = False


class LibraryUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=500)
    index_model: str = Field(default="bge-m3", max_length=120)
    is_public: bool = False


class LibrarySummary(BaseModel):
    id: int
    name: str
    description: str
    index_model: str
    is_public: bool = False
    created_at: str
    document_count: int = 0
    chunk_count: int = 0


class DocumentCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1)
    label: ChunkLabel
    source_format: SourceFormat = SourceFormat.manual
    chunking_options: ChunkingOptions | None = None


class DocumentUpdate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1)
    label: ChunkLabel
    source_format: SourceFormat = SourceFormat.manual
    chunking_options: ChunkingOptions | None = None


class DocumentSettingsUpdate(BaseModel):
    is_enabled: bool


class ChunkRecord(BaseModel):
    id: int
    chunk_index: int
    label: ChunkLabel
    page_number: int | None = None
    content: str
    created_at: str


class ChunkUpdate(BaseModel):
    content: str = Field(min_length=1)


class DocumentSummary(BaseModel):
    id: int
    library_id: int
    title: str
    source_type: ChunkLabel
    source_format: SourceFormat
    processing_status: DocumentStatus
    processing_error: str | None = None
    is_enabled: bool = True
    created_at: str
    chunk_count: int = 0


class DocumentDetail(DocumentSummary):
    content: str
    chunks: list[ChunkRecord]


class LibraryDetail(LibrarySummary):
    documents: list[DocumentSummary]


class ChunkingStrategyDescriptor(BaseModel):
    key: ChunkingStrategy
    label: str
    description: str
    recommended_for: list[str]
    parameter_hints: list[str]
    fields: list[ChunkingFieldDescriptor]


class GraphNode(BaseModel):
    id: str
    label: str
    weight: int
    document_count: int
    library_count: int


class GraphEdge(BaseModel):
    source: str
    target: str
    weight: int


class KnowledgeGraphSnapshot(BaseModel):
    nodes: list[GraphNode]
    edges: list[GraphEdge]


class GraphTopicDocumentSummary(BaseModel):
    document_id: int
    library_id: int
    library_name: str
    title: str
    chunk_count: int
    matched_chunk_count: int
    created_at: str
    preview: str
    duplicate_in_target: bool = False


class GraphTopicDocumentPackage(BaseModel):
    topic_id: str
    topic_label: str
    document_count: int
    total_chunk_count: int
    duplicate_count: int = 0
    documents: list[GraphTopicDocumentSummary]


class GraphTopicCloneRequest(BaseModel):
    library_id: int
    document_ids: list[int] = Field(default_factory=list)
    strategy: GraphCloneStrategy = GraphCloneStrategy.skip


class GraphTopicCloneResult(BaseModel):
    topic_id: str
    library_id: int
    cloned_document_count: int
    cloned_chunk_count: int
    skipped_document_count: int = 0
    duplicate_document_count: int = 0


class GraphTopicClonePreview(BaseModel):
    topic_id: str
    library_id: int
    selected_document_count: int
    estimated_new_document_count: int
    estimated_new_chunk_count: int
    duplicate_document_count: int
    skipped_document_count: int


class GraphResearchDirection(BaseModel):
    id: str
    title: str
    summary: str
    topic_ids: list[str]
    primary_topic_id: str
    supporting_document_count: int
    supporting_library_count: int
    recommended_reason: str
    package_document_count: int


class GraphResearchDirectionList(BaseModel):
    items: list[GraphResearchDirection]


class GraphMetricItem(BaseModel):
    label: str
    value: int


class PublicGraphAnalytics(BaseModel):
    total_source_documents: int
    total_source_chunks: int
    active_library_count: int
    topic_distribution: list[GraphMetricItem]
    library_contributions: list[GraphMetricItem]
