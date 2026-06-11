from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from app.core.config import settings


MODEL_DIRECTORY_MAP = {
    "bge-m3": "BAAI__bge-m3",
}


def _resolve_model_path(model_name: str) -> Path:
    model_dir_name = MODEL_DIRECTORY_MAP.get(model_name)
    if model_dir_name is None:
        raise ValueError(f"Unsupported embedding model: {model_name}")

    base_dir = Path(__file__).resolve().parents[2]
    model_path = (base_dir / settings.embedding_model_root / model_dir_name).resolve()
    if not model_path.exists():
        raise FileNotFoundError(
            f"Embedding model directory not found: {model_path}"
        )
    return model_path


def _resolve_device() -> str:
    if settings.embedding_device != "auto":
        return settings.embedding_device

    try:
        import torch

        if torch.cuda.is_available():
            return "cuda"
    except Exception:
        pass

    return "cpu"


@lru_cache(maxsize=4)
def get_embedding_model(model_name: str):
    try:
        from sentence_transformers import SentenceTransformer
    except ImportError as exc:
        raise RuntimeError(
            "sentence-transformers is not installed. Please install backend embedding dependencies first."
        ) from exc

    model_path = _resolve_model_path(model_name)
    return SentenceTransformer(str(model_path), device=_resolve_device(), trust_remote_code=True)


def embed_texts(model_name: str, texts: list[str]) -> list[list[float]]:
    if not texts:
        return []

    model = get_embedding_model(model_name)
    vectors = model.encode(
        texts,
        batch_size=min(16, max(1, len(texts))),
        normalize_embeddings=True,
        show_progress_bar=False,
        convert_to_numpy=True,
    )
    return vectors.tolist()
