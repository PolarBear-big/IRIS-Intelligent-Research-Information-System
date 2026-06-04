from __future__ import annotations

import sqlite3

from fastapi import HTTPException, status

from app.core.database import get_connection
from app.domain.knowledge_base import (
    ChunkRecord,
    ChunkLabel,
    DocumentCreate,
    DocumentDetail,
    DocumentSummary,
    DocumentUpdate,
    LibraryCreate,
    LibraryDetail,
    LibrarySummary,
    LibraryUpdate,
    SourceFormat,
)


def _split_into_chunks(content: str) -> list[str]:
    blocks = [block.strip() for block in content.split("\n\n") if block.strip()]
    if blocks:
        return blocks
    return [content.strip()]


def list_libraries() -> list[LibrarySummary]:
    query = """
        SELECT
            l.id,
            l.name,
            l.description,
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
            cursor = connection.execute(
                """
                INSERT INTO libraries (name, description)
                VALUES (?, ?)
                RETURNING id, name, description, created_at
                """,
                (payload.name.strip(), payload.description.strip()),
            )
            row = cursor.fetchone()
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
    try:
        with get_connection() as connection:
            row = connection.execute(
                """
                UPDATE libraries
                SET name = ?, description = ?
                WHERE id = ?
                RETURNING id, name, description, created_at
                """,
                (payload.name.strip(), payload.description.strip(), library_id),
            ).fetchone()
    except sqlite3.IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Library '{payload.name}' already exists.",
        ) from exc

    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Library not found.")

    detail = get_library(library_id)
    return LibrarySummary(
        id=row["id"],
        name=row["name"],
        description=row["description"],
        created_at=row["created_at"],
        document_count=detail.document_count,
        chunk_count=detail.chunk_count,
    )


def delete_library(library_id: int) -> None:
    with get_connection() as connection:
        row = connection.execute(
            "DELETE FROM libraries WHERE id = ? RETURNING id",
            (library_id,),
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Library not found.")


def create_document(library_id: int, payload: DocumentCreate) -> DocumentDetail:
    chunks = _split_into_chunks(payload.content)

    with get_connection() as connection:
        library_exists = connection.execute(
            "SELECT 1 FROM libraries WHERE id = ?",
            (library_id,),
        ).fetchone()
        if library_exists is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Library not found.")

        document_row = connection.execute(
            """
            INSERT INTO documents (library_id, title, source_type, source_format, content)
            VALUES (?, ?, ?, ?, ?)
            RETURNING id, library_id, title, source_type, source_format, content, created_at
            """,
            (
                library_id,
                payload.title.strip(),
                payload.label.value,
                payload.source_format.value,
                payload.content.strip(),
            ),
        ).fetchone()

        chunk_records: list[ChunkRecord] = []
        for index, chunk_content in enumerate(chunks):
            chunk_row = connection.execute(
                """
                INSERT INTO chunks (document_id, chunk_index, label, content)
                VALUES (?, ?, ?, ?)
                RETURNING id, chunk_index, label, content, created_at
                """,
                (document_row["id"], index, payload.label.value, chunk_content),
            ).fetchone()
            chunk_records.append(ChunkRecord(**dict(chunk_row)))

    return DocumentDetail(
        id=document_row["id"],
        library_id=document_row["library_id"],
        title=document_row["title"],
        source_type=ChunkLabel(document_row["source_type"]),
        source_format=SourceFormat(document_row["source_format"]),
        content=document_row["content"],
        created_at=document_row["created_at"],
        chunk_count=len(chunk_records),
        chunks=chunk_records,
    )


def update_document(library_id: int, document_id: int, payload: DocumentUpdate) -> DocumentDetail:
    chunks = _split_into_chunks(payload.content)

    with get_connection() as connection:
        document_row = connection.execute(
            """
            UPDATE documents
            SET title = ?, source_type = ?, source_format = ?, content = ?
            WHERE id = ? AND library_id = ?
            RETURNING id, library_id, title, source_type, source_format, content, created_at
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

        connection.execute("DELETE FROM chunks WHERE document_id = ?", (document_id,))

        chunk_records: list[ChunkRecord] = []
        for index, chunk_content in enumerate(chunks):
            chunk_row = connection.execute(
                """
                INSERT INTO chunks (document_id, chunk_index, label, content)
                VALUES (?, ?, ?, ?)
                RETURNING id, chunk_index, label, content, created_at
                """,
                (document_id, index, payload.label.value, chunk_content),
            ).fetchone()
            chunk_records.append(ChunkRecord(**dict(chunk_row)))

    return DocumentDetail(
        id=document_row["id"],
        library_id=document_row["library_id"],
        title=document_row["title"],
        source_type=ChunkLabel(document_row["source_type"]),
        source_format=SourceFormat(document_row["source_format"]),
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
        content=document_row["content"],
        created_at=document_row["created_at"],
        chunk_count=len(chunks),
        chunks=chunks,
    )


def delete_document(library_id: int, document_id: int) -> None:
    with get_connection() as connection:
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
