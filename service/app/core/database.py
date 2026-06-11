from __future__ import annotations

import sqlite3
from pathlib import Path

from app.core.config import settings


def _resolve_database_path() -> Path:
    base_dir = Path(__file__).resolve().parents[2]
    return (base_dir / settings.sqlite_path).resolve()


def resolve_vector_index_root() -> Path:
    base_dir = Path(__file__).resolve().parents[2]
    return (base_dir / settings.vector_index_root).resolve()


def get_connection() -> sqlite3.Connection:
    db_path = _resolve_database_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(db_path)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def init_db() -> None:
    with get_connection() as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS libraries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                description TEXT NOT NULL DEFAULT '',
                index_model TEXT NOT NULL DEFAULT 'bge-m3',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS documents (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                library_id INTEGER NOT NULL,
                title TEXT NOT NULL,
                source_type TEXT NOT NULL,
                source_format TEXT NOT NULL DEFAULT 'manual',
                processing_status TEXT NOT NULL DEFAULT 'completed',
                processing_error TEXT,
                is_enabled INTEGER NOT NULL DEFAULT 1,
                content TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (library_id) REFERENCES libraries(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS chunks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                document_id INTEGER NOT NULL,
                chunk_index INTEGER NOT NULL,
                label TEXT NOT NULL,
                page_number INTEGER,
                content TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS chunk_vectors (
                chunk_id INTEGER PRIMARY KEY,
                library_id INTEGER NOT NULL,
                document_id INTEGER NOT NULL,
                vector_id INTEGER NOT NULL UNIQUE,
                model_name TEXT NOT NULL,
                dimension INTEGER NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (chunk_id) REFERENCES chunks(id) ON DELETE CASCADE,
                FOREIGN KEY (library_id) REFERENCES libraries(id) ON DELETE CASCADE,
                FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
            );
            """
        )
        columns = {
            row["name"]
            for row in connection.execute("PRAGMA table_info(documents)").fetchall()
        }
        if "source_format" not in columns:
            connection.execute(
                "ALTER TABLE documents ADD COLUMN source_format TEXT NOT NULL DEFAULT 'manual'"
            )
        if "processing_status" not in columns:
            connection.execute(
                "ALTER TABLE documents ADD COLUMN processing_status TEXT NOT NULL DEFAULT 'completed'"
            )
        if "processing_error" not in columns:
            connection.execute("ALTER TABLE documents ADD COLUMN processing_error TEXT")
        if "is_enabled" not in columns:
            connection.execute(
                "ALTER TABLE documents ADD COLUMN is_enabled INTEGER NOT NULL DEFAULT 1"
            )
        library_columns = {
            row["name"]
            for row in connection.execute("PRAGMA table_info(libraries)").fetchall()
        }
        if "index_model" not in library_columns:
            connection.execute(
                "ALTER TABLE libraries ADD COLUMN index_model TEXT NOT NULL DEFAULT 'bge-m3'"
            )
        chunk_columns = {
            row["name"]
            for row in connection.execute("PRAGMA table_info(chunks)").fetchall()
        }
        if "page_number" not in chunk_columns:
            connection.execute("ALTER TABLE chunks ADD COLUMN page_number INTEGER")
        vector_root = resolve_vector_index_root()
        vector_root.mkdir(parents=True, exist_ok=True)
