from __future__ import annotations

import sqlite3
from pathlib import Path

from app.core.database import resolve_vector_index_root


def _library_index_path(library_id: int) -> Path:
    return resolve_vector_index_root() / f"library_{library_id}.faiss"


def _load_faiss():
    try:
        import faiss
    except ImportError as exc:
        raise RuntimeError(
            "faiss-cpu is not installed. Please install backend vector store dependencies first."
        ) from exc
    return faiss


def _load_index(faiss, path: Path, dimension: int):
    if path.exists():
        return faiss.read_index(str(path))
    return faiss.IndexIDMap2(faiss.IndexFlatIP(dimension))


def upsert_chunk_vectors(
    connection: sqlite3.Connection,
    library_id: int,
    document_id: int,
    chunk_ids: list[int],
    model_name: str,
    vectors: list[list[float]],
) -> None:
    if not chunk_ids or not vectors:
        return

    if len(chunk_ids) != len(vectors):
        raise ValueError("chunk_ids and vectors length mismatch")

    faiss = _load_faiss()
    import numpy as np

    dimension = len(vectors[0])
    index_path = _library_index_path(library_id)
    index = _load_index(faiss, index_path, dimension)

    ids_array = np.asarray(chunk_ids, dtype="int64")
    vectors_array = np.asarray(vectors, dtype="float32")

    existing_rows = connection.execute(
        """
        SELECT vector_id
        FROM chunk_vectors
        WHERE chunk_id IN ({placeholders})
        """.format(placeholders=",".join("?" for _ in chunk_ids)),
        chunk_ids,
    ).fetchall()
    if existing_rows:
        existing_ids = np.asarray([row["vector_id"] for row in existing_rows], dtype="int64")
        index.remove_ids(existing_ids)

    index.add_with_ids(vectors_array, ids_array)
    faiss.write_index(index, str(index_path))

    connection.executemany(
        """
        INSERT INTO chunk_vectors (chunk_id, library_id, document_id, vector_id, model_name, dimension)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(chunk_id) DO UPDATE SET
            library_id = excluded.library_id,
            document_id = excluded.document_id,
            vector_id = excluded.vector_id,
            model_name = excluded.model_name,
            dimension = excluded.dimension
        """,
        [
            (chunk_id, library_id, document_id, chunk_id, model_name, dimension)
            for chunk_id in chunk_ids
        ],
    )


def delete_document_vectors(
    connection: sqlite3.Connection,
    library_id: int,
    document_id: int,
) -> None:
    rows = connection.execute(
        """
        SELECT vector_id
        FROM chunk_vectors
        WHERE library_id = ? AND document_id = ?
        """,
        (library_id, document_id),
    ).fetchall()
    if not rows:
        return

    index_path = _library_index_path(library_id)
    if index_path.exists():
        faiss = _load_faiss()
        import numpy as np

        index = faiss.read_index(str(index_path))
        ids = np.asarray([row["vector_id"] for row in rows], dtype="int64")
        index.remove_ids(ids)
        faiss.write_index(index, str(index_path))

    connection.execute(
        "DELETE FROM chunk_vectors WHERE library_id = ? AND document_id = ?",
        (library_id, document_id),
    )


def delete_library_vector_index(library_id: int) -> None:
    index_path = _library_index_path(library_id)
    index_path.unlink(missing_ok=True)


def delete_chunk_vector(
    connection: sqlite3.Connection,
    library_id: int,
    chunk_id: int,
) -> None:
    row = connection.execute(
        """
        SELECT vector_id
        FROM chunk_vectors
        WHERE library_id = ? AND chunk_id = ?
        """,
        (library_id, chunk_id),
    ).fetchone()
    if row is None:
        return

    index_path = _library_index_path(library_id)
    if index_path.exists():
        faiss = _load_faiss()
        import numpy as np

        index = faiss.read_index(str(index_path))
        ids = np.asarray([row["vector_id"]], dtype="int64")
        index.remove_ids(ids)
        faiss.write_index(index, str(index_path))

    connection.execute(
        "DELETE FROM chunk_vectors WHERE library_id = ? AND chunk_id = ?",
        (library_id, chunk_id),
    )


def search_library_vectors(
    library_id: int,
    query_vector: list[float],
    top_k: int,
) -> list[tuple[int, float]]:
    index_path = _library_index_path(library_id)
    if not index_path.exists():
        return []

    faiss = _load_faiss()
    import numpy as np

    index = faiss.read_index(str(index_path))
    query = np.asarray([query_vector], dtype="float32")
    limit = max(1, top_k)
    scores, ids = index.search(query, limit)

    matches: list[tuple[int, float]] = []
    for chunk_id, score in zip(ids[0].tolist(), scores[0].tolist(), strict=False):
        if int(chunk_id) == -1:
            continue
        matches.append((int(chunk_id), float(score)))
    return matches
