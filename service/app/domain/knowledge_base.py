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


class LibraryCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=500)
    index_model: str = Field(default="text-embedding-3-large", max_length=120)


class LibraryUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=500)
    index_model: str = Field(default="text-embedding-3-large", max_length=120)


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


class DocumentUpdate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1)
    label: ChunkLabel
    source_format: SourceFormat = SourceFormat.manual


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
