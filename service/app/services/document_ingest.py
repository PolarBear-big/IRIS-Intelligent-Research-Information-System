from __future__ import annotations

import os
import tempfile
from dataclasses import dataclass
from pathlib import Path

from fastapi import HTTPException, UploadFile, status


@dataclass
class ParsedChunk:
    content: str
    page_number: int | None


@dataclass
class ParsedDocument:
    title: str
    content: str
    chunks: list[ParsedChunk]


def _prepare_unstructured_runtime() -> None:
    os.environ.setdefault("MPLCONFIGDIR", "/tmp/matplotlib")
    os.environ.setdefault("NUMBA_CACHE_DIR", "/tmp/numba")
    Path(os.environ["MPLCONFIGDIR"]).mkdir(parents=True, exist_ok=True)
    Path(os.environ["NUMBA_CACHE_DIR"]).mkdir(parents=True, exist_ok=True)


async def parse_pdf_upload(upload: UploadFile) -> ParsedDocument:
    if upload.content_type not in {"application/pdf", "application/x-pdf"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only PDF files are supported.",
        )

    _prepare_unstructured_runtime()

    suffix = Path(upload.filename or "document.pdf").suffix or ".pdf"
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as temp_file:
        temp_path = Path(temp_file.name)
        temp_file.write(await upload.read())

    try:
        from unstructured.partition.pdf import partition_pdf

        elements = partition_pdf(filename=str(temp_path), strategy="fast")
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"PDF parsing failed: {exc}",
        ) from exc
    finally:
        temp_path.unlink(missing_ok=True)

    chunks: list[ParsedChunk] = []
    full_text_parts: list[str] = []
    for element in elements:
        text = getattr(element, "text", "").strip()
        if not text:
            continue
        metadata = getattr(element, "metadata", None)
        page_number = getattr(metadata, "page_number", None) if metadata is not None else None
        chunks.append(ParsedChunk(content=text, page_number=page_number))
        full_text_parts.append(text)

    if not chunks:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No extractable text found in the PDF.",
        )

    return ParsedDocument(
        title=Path(upload.filename or "document.pdf").stem,
        content="\n\n".join(full_text_parts),
        chunks=chunks,
    )
