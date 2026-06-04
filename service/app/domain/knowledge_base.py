from __future__ import annotations

from enum import Enum

from pydantic import BaseModel, Field


class ChunkLabel(str, Enum):
    source = "source"
    note = "note"


class SourceFormat(str, Enum):
    manual = "manual"
    markdown = "markdown"


class LibraryCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=500)


class LibraryUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=500)


class LibrarySummary(BaseModel):
    id: int
    name: str
    description: str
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


class ChunkRecord(BaseModel):
    id: int
    chunk_index: int
    label: ChunkLabel
    content: str
    created_at: str


class DocumentSummary(BaseModel):
    id: int
    library_id: int
    title: str
    source_type: ChunkLabel
    source_format: SourceFormat
    created_at: str
    chunk_count: int = 0


class DocumentDetail(DocumentSummary):
    content: str
    chunks: list[ChunkRecord]


class LibraryDetail(LibrarySummary):
    documents: list[DocumentSummary]
