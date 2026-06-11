from __future__ import annotations

import sqlite3

from fastapi import HTTPException, status

from app.core.database import get_connection
from app.domain.knowledge_base import (
    ChunkRecord,
    ChunkLabel,
    ChunkingOptions,
    DocumentCreate,
    DocumentDetail,
    DocumentSettingsUpdate,
    DocumentStatus,
    DocumentSummary,
    DocumentUpdate,
    LibraryCreate,
    LibraryDetail,
    LibrarySummary,
    LibraryUpdate,
    SourceFormat,
)
from app.services.chunking import chunk_parsed_chunks, chunk_text
from app.services.document_ingest import ParsedChunk, ParsedDocument
from app.services.embedding import embed_texts
from app.services.vector_store import (
    delete_document_vectors,
    delete_library_vector_index,
    upsert_chunk_vectors,
)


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


def list_libraries() -> list[LibrarySummary]:
    query = """
        SELECT
            l.id,
            l.name,
            l.description,
            l.index_model,
            l.created_at,
            COUNT(DISTINCT d.id) AS document_count,
            COUNT(c.id) AS chunk_count
        FROM libraries l
        LEFT JOIN documents d ON d.library_id = l.id
        LEFT JOIN chunks c ON c.document_id = d.id
        GROUP BY l.id
        ORDER BY l.created_at DESC, l.id DESC
    """
    with get_connection() as connection:
        rows = connection.execute(query).fetchall()
    return [LibrarySummary(**dict(row)) for row in rows]


def create_library(payload: LibraryCreate) -> LibrarySummary:
    try:
        with get_connection() as connection:
            row = connection.execute(
                """
                INSERT INTO libraries (name, description, index_model)
                VALUES (?, ?, ?)
                RETURNING id, name, description, index_model, created_at
                """,
                (
                    payload.name.strip(),
                    payload.description.strip(),
                    payload.index_model.strip(),
                ),
            ).fetchone()
    except sqlite3.IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Library '{payload.name}' already exists.",
        ) from exc

    return LibrarySummary(**dict(row), document_count=0, chunk_count=0)


def get_library(library_id: int) -> LibraryDetail:
    with get_connection() as connection:
        library_row = connection.execute(
            """
            SELECT
                l.id,
                l.name,
                l.description,
                l.index_model,
                l.created_at,
                COUNT(DISTINCT d.id) AS document_count,
                COUNT(c.id) AS chunk_count
            FROM libraries l
            LEFT JOIN documents d ON d.library_id = l.id
            LEFT JOIN chunks c ON c.document_id = d.id
            WHERE l.id = ?
            GROUP BY l.id
            """,
            (library_id,),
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


def update_library(library_id: int, payload: LibraryUpdate) -> LibrarySummary:
    current_detail = get_library(library_id)
    if current_detail.index_model != payload.index_model.strip() and current_detail.document_count > 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This library already contains documents. Changing index_model requires a future re-index flow.",
        )

    try:
        with get_connection() as connection:
            row = connection.execute(
                """
                UPDATE libraries
                SET name = ?, description = ?, index_model = ?
                WHERE id = ?
                RETURNING id, name, description, index_model, created_at
                """,
                (
                    payload.name.strip(),
                    payload.description.strip(),
                    payload.index_model.strip(),
                    library_id,
                ),
            ).fetchone()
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
        created_at=row["created_at"],
        document_count=current_detail.document_count,
        chunk_count=current_detail.chunk_count,
    )


def delete_library(library_id: int) -> None:
    with get_connection() as connection:
        row = connection.execute(
            "DELETE FROM libraries WHERE id = ? RETURNING id",
            (library_id,),
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Library not found.")
    delete_library_vector_index(library_id)


def create_document(library_id: int, payload: DocumentCreate) -> DocumentDetail:
    parsed_chunks = chunk_text(payload.content, payload.chunking_options)

    with get_connection() as connection:
        library_row = connection.execute(
            "SELECT id, index_model FROM libraries WHERE id = ?",
            (library_id,),
        ).fetchone()
        if library_row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Library not found.")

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


def update_document(library_id: int, document_id: int, payload: DocumentUpdate) -> DocumentDetail:
    parsed_chunks = chunk_text(payload.content, payload.chunking_options)

    with get_connection() as connection:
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

        library_row = connection.execute(
            "SELECT id, index_model FROM libraries WHERE id = ?",
            (library_id,),
        ).fetchone()
        if library_row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Library not found.")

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


def get_document(library_id: int, document_id: int) -> DocumentDetail:
    with get_connection() as connection:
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


def delete_document(library_id: int, document_id: int) -> None:
    with get_connection() as connection:
        delete_document_vectors(connection, library_id, document_id)
        row = connection.execute(
            """
            DELETE FROM documents
            WHERE id = ? AND library_id = ?
            RETURNING id
            """,
            (document_id, library_id),
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")


def create_parsed_document(
    library_id: int,
    label: ChunkLabel,
    source_format: SourceFormat,
    parsed_document: ParsedDocument,
    chunking_options: ChunkingOptions | None = None,
) -> DocumentDetail:
    parsed_chunks = chunk_parsed_chunks(parsed_document.chunks, chunking_options)
    document_content = "\n\n".join(chunk.content for chunk in parsed_chunks) or parsed_document.content

    with get_connection() as connection:
        library_row = connection.execute(
            "SELECT id, index_model FROM libraries WHERE id = ?",
            (library_id,),
        ).fetchone()
        if library_row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Library not found.")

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
    library_id: int,
    document_id: int,
    payload: DocumentSettingsUpdate,
) -> DocumentSummary:
    with get_connection() as connection:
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

    return DocumentSummary(**dict(row), chunk_count=chunk_count_row["chunk_count"])
