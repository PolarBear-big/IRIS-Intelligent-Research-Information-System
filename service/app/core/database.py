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
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS auth_sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                token TEXT NOT NULL UNIQUE,
                expires_at TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS libraries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                owner_user_id INTEGER,
                name TEXT NOT NULL UNIQUE,
                description TEXT NOT NULL DEFAULT '',
                is_public INTEGER NOT NULL DEFAULT 0,
                index_model TEXT NOT NULL DEFAULT 'bge-m3',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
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

            CREATE TABLE IF NOT EXISTS apps (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                owner_user_id INTEGER,
                name TEXT NOT NULL UNIQUE,
                description TEXT NOT NULL DEFAULT '',
                agent_mode TEXT NOT NULL DEFAULT 'general',
                opening_message TEXT NOT NULL DEFAULT '',
                system_prompt TEXT NOT NULL DEFAULT '',
                chat_provider TEXT NOT NULL DEFAULT 'openai',
                chat_model TEXT NOT NULL DEFAULT 'gpt-4o-mini',
                api_key TEXT,
                temperature REAL NOT NULL DEFAULT 0.2,
                max_tokens INTEGER NOT NULL DEFAULT 4000,
                status TEXT NOT NULL DEFAULT 'draft',
                retrieval_enabled INTEGER NOT NULL DEFAULT 1,
                allow_note_chunks INTEGER NOT NULL DEFAULT 0,
                top_k INTEGER NOT NULL DEFAULT 6,
                require_citations INTEGER NOT NULL DEFAULT 1,
                fallback_to_general INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS app_libraries (
                app_id INTEGER NOT NULL,
                library_id INTEGER NOT NULL,
                PRIMARY KEY (app_id, library_id),
                FOREIGN KEY (app_id) REFERENCES apps(id) ON DELETE CASCADE,
                FOREIGN KEY (library_id) REFERENCES libraries(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS conversations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                app_id INTEGER NOT NULL,
                title TEXT NOT NULL,
                app_name_snapshot TEXT NOT NULL,
                agent_mode_snapshot TEXT NOT NULL DEFAULT 'general',
                opening_message_snapshot TEXT NOT NULL DEFAULT '',
                system_prompt_snapshot TEXT NOT NULL DEFAULT '',
                chat_provider TEXT NOT NULL,
                chat_model TEXT NOT NULL,
                temperature REAL NOT NULL DEFAULT 0.2,
                max_tokens INTEGER NOT NULL DEFAULT 4000,
                retrieval_enabled INTEGER NOT NULL DEFAULT 1,
                allow_note_chunks INTEGER NOT NULL DEFAULT 0,
                top_k INTEGER NOT NULL DEFAULT 6,
                require_citations INTEGER NOT NULL DEFAULT 1,
                fallback_to_general INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (app_id) REFERENCES apps(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS conversation_libraries (
                conversation_id INTEGER NOT NULL,
                library_id INTEGER NOT NULL,
                PRIMARY KEY (conversation_id, library_id),
                FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
                FOREIGN KEY (library_id) REFERENCES libraries(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                conversation_id INTEGER NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS chat_traces (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                conversation_id INTEGER NOT NULL,
                assistant_message_id INTEGER NOT NULL UNIQUE,
                user_message_id INTEGER,
                provider TEXT NOT NULL,
                model TEXT NOT NULL,
                temperature REAL NOT NULL,
                max_tokens INTEGER NOT NULL,
                retrieval_enabled INTEGER NOT NULL DEFAULT 1,
                allow_note_chunks INTEGER NOT NULL DEFAULT 0,
                top_k INTEGER NOT NULL DEFAULT 6,
                require_citations INTEGER NOT NULL DEFAULT 1,
                fallback_to_general INTEGER NOT NULL DEFAULT 0,
                fallback_used INTEGER NOT NULL DEFAULT 0,
                response_time_ms INTEGER NOT NULL DEFAULT 0,
                user_input TEXT NOT NULL DEFAULT '',
                system_prompt_snapshot TEXT NOT NULL DEFAULT '',
                llm_messages_json TEXT NOT NULL DEFAULT '[]',
                libraries_json TEXT NOT NULL DEFAULT '[]',
                citations_json TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
                FOREIGN KEY (assistant_message_id) REFERENCES messages(id) ON DELETE CASCADE,
                FOREIGN KEY (user_message_id) REFERENCES messages(id) ON DELETE SET NULL
            );

            CREATE TABLE IF NOT EXISTS graph_cache (
                cache_key TEXT PRIMARY KEY,
                payload_json TEXT NOT NULL,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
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
        if "owner_user_id" not in library_columns:
            connection.execute("ALTER TABLE libraries ADD COLUMN owner_user_id INTEGER")
        if "is_public" not in library_columns:
            connection.execute("ALTER TABLE libraries ADD COLUMN is_public INTEGER NOT NULL DEFAULT 0")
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
        app_columns = {
            row["name"]
            for row in connection.execute("PRAGMA table_info(apps)").fetchall()
        }
        if app_columns and "owner_user_id" not in app_columns:
            connection.execute("ALTER TABLE apps ADD COLUMN owner_user_id INTEGER")
        if app_columns and "opening_message" not in app_columns:
            connection.execute("ALTER TABLE apps ADD COLUMN opening_message TEXT NOT NULL DEFAULT ''")
        if app_columns and "agent_mode" not in app_columns:
            connection.execute("ALTER TABLE apps ADD COLUMN agent_mode TEXT NOT NULL DEFAULT 'general'")
        if app_columns and "system_prompt" not in app_columns:
            connection.execute("ALTER TABLE apps ADD COLUMN system_prompt TEXT NOT NULL DEFAULT ''")
        if app_columns and "chat_provider" not in app_columns:
            connection.execute("ALTER TABLE apps ADD COLUMN chat_provider TEXT NOT NULL DEFAULT 'openai'")
        if app_columns and "chat_model" not in app_columns:
            connection.execute("ALTER TABLE apps ADD COLUMN chat_model TEXT NOT NULL DEFAULT 'gpt-4o-mini'")
        if app_columns and "api_key" not in app_columns:
            connection.execute("ALTER TABLE apps ADD COLUMN api_key TEXT")
        if app_columns and "temperature" not in app_columns:
            connection.execute("ALTER TABLE apps ADD COLUMN temperature REAL NOT NULL DEFAULT 0.2")
        if app_columns and "max_tokens" not in app_columns:
            connection.execute("ALTER TABLE apps ADD COLUMN max_tokens INTEGER NOT NULL DEFAULT 4000")
        if app_columns and "status" not in app_columns:
            connection.execute("ALTER TABLE apps ADD COLUMN status TEXT NOT NULL DEFAULT 'draft'")
        if app_columns and "retrieval_enabled" not in app_columns:
            connection.execute("ALTER TABLE apps ADD COLUMN retrieval_enabled INTEGER NOT NULL DEFAULT 1")
        if app_columns and "allow_note_chunks" not in app_columns:
            connection.execute("ALTER TABLE apps ADD COLUMN allow_note_chunks INTEGER NOT NULL DEFAULT 0")
        if app_columns and "top_k" not in app_columns:
            connection.execute("ALTER TABLE apps ADD COLUMN top_k INTEGER NOT NULL DEFAULT 6")
        if app_columns and "require_citations" not in app_columns:
            connection.execute("ALTER TABLE apps ADD COLUMN require_citations INTEGER NOT NULL DEFAULT 1")
        if app_columns and "fallback_to_general" not in app_columns:
            connection.execute("ALTER TABLE apps ADD COLUMN fallback_to_general INTEGER NOT NULL DEFAULT 0")
        if app_columns and "updated_at" not in app_columns:
            connection.execute(
                "ALTER TABLE apps ADD COLUMN updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP"
            )
        conversation_columns = {
            row["name"]
            for row in connection.execute("PRAGMA table_info(conversations)").fetchall()
        }
        if conversation_columns and "agent_mode_snapshot" not in conversation_columns:
            connection.execute(
                "ALTER TABLE conversations ADD COLUMN agent_mode_snapshot TEXT NOT NULL DEFAULT 'general'"
            )
        if conversation_columns and "temperature" not in conversation_columns:
            connection.execute(
                "ALTER TABLE conversations ADD COLUMN temperature REAL NOT NULL DEFAULT 0.2"
            )
        if conversation_columns and "max_tokens" not in conversation_columns:
            connection.execute(
                "ALTER TABLE conversations ADD COLUMN max_tokens INTEGER NOT NULL DEFAULT 4000"
            )
        vector_root = resolve_vector_index_root()
        vector_root.mkdir(parents=True, exist_ok=True)
