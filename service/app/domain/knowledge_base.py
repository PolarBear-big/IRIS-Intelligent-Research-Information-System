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


class LibraryUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=500)
    index_model: str = Field(default="bge-m3", max_length=120)


class LibrarySummary(BaseModel):
    id: int
    name: str
    description: str
    index_model: str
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
