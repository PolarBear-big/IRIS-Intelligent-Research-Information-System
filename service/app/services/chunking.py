from __future__ import annotations

import re
from dataclasses import dataclass

from app.domain.knowledge_base import (
    ChunkingFieldDescriptor,
    ChunkingOptions,
    ChunkingStrategy,
    ChunkingStrategyDescriptor,
)
from app.services.document_ingest import ParsedChunk


DEFAULT_CHUNKING_OPTIONS = ChunkingOptions()


@dataclass
class ChunkPiece:
    text: str
    page_number: int | None


def get_chunking_strategy_descriptors() -> list[ChunkingStrategyDescriptor]:
    return [
        ChunkingStrategyDescriptor(
            key=ChunkingStrategy.fixed_size,
            label="固定大小分块",
            description="按固定字符长度切分文本，适合结构较规整的原文。",
            recommended_for=["OCR 后的纯文本", "章节结构简单的资料", "需要稳定块长度的索引场景"],
            parameter_hints=[
                "建议配置 max_chunk_size 和 chunk_overlap。",
                "原文长度明显大于单块长度时效果更稳定。",
            ],
            fields=[
                ChunkingFieldDescriptor(
                    key="max_chunk_size",
                    label="单块最大长度",
                    input_type="number",
                    help_text="控制每个文本块的目标字符长度，值越大单块上下文越完整。",
                    min_value=200,
                    max_value=6000,
                    step=100,
                    default_value=1200,
                ),
                ChunkingFieldDescriptor(
                    key="chunk_overlap",
                    label="块间重叠长度",
                    input_type="number",
                    help_text="相邻文本块保留的重复字符数，适合减少切分边界的信息损失。",
                    min_value=0,
                    max_value=1000,
                    step=20,
                    default_value=120,
                ),
            ],
        ),
        ChunkingStrategyDescriptor(
            key=ChunkingStrategy.recursive,
            label="递归字符分块",
            description="优先按段落、换行、标点递归切分，再落到目标块大小。",
            recommended_for=["PDF 提取文本", "Markdown 文档", "带段落结构的学术资料"],
            parameter_hints=[
                "适合 PDF、Markdown 等结构化文本。",
                "可调 separators、max_chunk_size、chunk_overlap。",
            ],
            fields=[
                ChunkingFieldDescriptor(
                    key="max_chunk_size",
                    label="单块最大长度",
                    input_type="number",
                    help_text="超过该长度后会继续按分隔符递归拆分。",
                    min_value=200,
                    max_value=6000,
                    step=100,
                    default_value=1200,
                ),
                ChunkingFieldDescriptor(
                    key="chunk_overlap",
                    label="块间重叠长度",
                    input_type="number",
                    help_text="保留一定重叠内容，适合跨段推理和召回。",
                    min_value=0,
                    max_value=1000,
                    step=20,
                    default_value=120,
                ),
                ChunkingFieldDescriptor(
                    key="separators",
                    label="优先分隔符",
                    input_type="textarea",
                    help_text="按优先级填写分隔符，建议一行一个，例如空行、换行、句号。",
                    placeholder="\\n\\n\n\\n\n。\n！\n？\n. \n空格",
                    default_value="\\n\\n\n\\n\n。\n！\n？\n. \n ",
                ),
            ],
        ),
        ChunkingStrategyDescriptor(
            key=ChunkingStrategy.semantic,
            label="语义分块",
            description="按句子和段落语义窗口聚合，尽量让一块内容完整表达一个局部主题。",
            recommended_for=["综述类长文", "研究笔记", "连续自然语言段落较多的内容"],
            parameter_hints=[
                "适合长文、综述、笔记等自然语言密集文本。",
                "可调 sentence_window_size、max_chunk_size、min_chunk_length。",
            ],
            fields=[
                ChunkingFieldDescriptor(
                    key="max_chunk_size",
                    label="单块最大长度",
                    input_type="number",
                    help_text="语义聚合后的单块目标上限，避免单块过长影响召回。",
                    min_value=200,
                    max_value=6000,
                    step=100,
                    default_value=1200,
                ),
                ChunkingFieldDescriptor(
                    key="min_chunk_length",
                    label="最小成块长度",
                    input_type="number",
                    help_text="只有累计到该长度后才优先换块，减少过短语义片段。",
                    min_value=0,
                    max_value=4000,
                    step=50,
                    default_value=200,
                ),
                ChunkingFieldDescriptor(
                    key="sentence_window_size",
                    label="句子窗口大小",
                    input_type="number",
                    help_text="控制语义窗口保留的句子数量，窗口越大上下文越连续。",
                    min_value=1,
                    max_value=20,
                    step=1,
                    default_value=6,
                ),
            ],
        ),
    ]


def chunk_parsed_chunks(
    parsed_chunks: list[ParsedChunk],
    options: ChunkingOptions | None = None,
) -> list[ParsedChunk]:
    config = options or DEFAULT_CHUNKING_OPTIONS
    pieces = [
        ChunkPiece(text=chunk.content.strip(), page_number=chunk.page_number)
        for chunk in parsed_chunks
        if chunk.content.strip()
    ]

    if not pieces:
        return []

    if config.strategy == ChunkingStrategy.fixed_size:
        return _chunk_fixed_size(pieces, config)
    if config.strategy == ChunkingStrategy.semantic:
        return _chunk_semantic(pieces, config)
    return _chunk_recursive(pieces, config)


def chunk_text(
    content: str,
    options: ChunkingOptions | None = None,
) -> list[ParsedChunk]:
    blocks = [block.strip() for block in content.split("\n\n") if block.strip()]
    source = [ParsedChunk(content=block, page_number=None) for block in blocks or [content.strip()]]
    return chunk_parsed_chunks(source, options)


def _chunk_fixed_size(pieces: list[ChunkPiece], options: ChunkingOptions) -> list[ParsedChunk]:
    text = "\n\n".join(piece.text for piece in pieces)
    page_numbers = [piece.page_number for piece in pieces]

    chunks: list[ParsedChunk] = []
    start = 0
    while start < len(text):
        end = min(start + options.max_chunk_size, len(text))
        chunk_text = text[start:end].strip()
        if chunk_text:
            chunks.append(
                ParsedChunk(
                    content=chunk_text,
                    page_number=next((page for page in page_numbers if page is not None), None),
                )
            )
        if end >= len(text):
            break
        start = max(0, end - options.chunk_overlap)
    return chunks


def _chunk_recursive(pieces: list[ChunkPiece], options: ChunkingOptions) -> list[ParsedChunk]:
    split_pieces: list[ChunkPiece] = []
    for piece in pieces:
        split_pieces.extend(_split_piece_recursively(piece, options))
    return _merge_pieces(split_pieces, options)


def _split_piece_recursively(piece: ChunkPiece, options: ChunkingOptions) -> list[ChunkPiece]:
    if len(piece.text) <= options.max_chunk_size:
        return [piece]

    for separator in options.separators:
        if separator and separator in piece.text:
            parts = [part.strip() for part in piece.text.split(separator) if part.strip()]
            if len(parts) <= 1:
                continue
            result: list[ChunkPiece] = []
            for part in parts:
                result.extend(
                    _split_piece_recursively(
                        ChunkPiece(text=part, page_number=piece.page_number),
                        options,
                    )
                )
            return result

    return [
        ChunkPiece(
            text=piece.text[index : index + options.max_chunk_size],
            page_number=piece.page_number,
        )
        for index in range(0, len(piece.text), options.max_chunk_size)
    ]


def _chunk_semantic(pieces: list[ChunkPiece], options: ChunkingOptions) -> list[ParsedChunk]:
    sentence_pieces: list[ChunkPiece] = []
    for piece in pieces:
        sentences = [
            sentence.strip()
            for sentence in re.split(r"(?<=[。！？.!?])\s+", piece.text)
            if sentence.strip()
        ]
        if not sentences:
            sentence_pieces.append(piece)
            continue
        sentence_pieces.extend(
            ChunkPiece(text=sentence, page_number=piece.page_number) for sentence in sentences
        )

    chunks: list[ParsedChunk] = []
    bucket: list[ChunkPiece] = []
    bucket_length = 0

    for piece in sentence_pieces:
        projected = bucket_length + len(piece.text)
        should_flush = (
            bucket
            and projected > options.max_chunk_size
            and bucket_length >= options.min_chunk_length
        )
        if should_flush:
            chunks.append(
                ParsedChunk(
                    content=" ".join(item.text for item in bucket).strip(),
                    page_number=next((item.page_number for item in bucket if item.page_number is not None), None),
                )
            )
            bucket = bucket[-options.sentence_window_size :] if options.chunk_overlap > 0 else []
            bucket_length = sum(len(item.text) for item in bucket)

        bucket.append(piece)
        bucket_length += len(piece.text)

    if bucket:
        chunks.append(
            ParsedChunk(
                content=" ".join(item.text for item in bucket).strip(),
                page_number=next((item.page_number for item in bucket if item.page_number is not None), None),
            )
        )

    return chunks


def _merge_pieces(pieces: list[ChunkPiece], options: ChunkingOptions) -> list[ParsedChunk]:
    merged: list[ParsedChunk] = []
    buffer: list[ChunkPiece] = []
    buffer_length = 0

    for piece in pieces:
        projected = buffer_length + len(piece.text)
        if buffer and projected > options.max_chunk_size:
            merged.append(
                ParsedChunk(
                    content="\n\n".join(item.text for item in buffer).strip(),
                    page_number=next((item.page_number for item in buffer if item.page_number is not None), None),
                )
            )
            if options.chunk_overlap > 0:
                overlap_text = merged[-1].content[-options.chunk_overlap :].strip()
                buffer = [ChunkPiece(text=overlap_text, page_number=piece.page_number)] if overlap_text else []
                buffer_length = len(overlap_text)
            else:
                buffer = []
                buffer_length = 0

        buffer.append(piece)
        buffer_length += len(piece.text)

    if buffer:
        merged.append(
            ParsedChunk(
                content="\n\n".join(item.text for item in buffer).strip(),
                page_number=next((item.page_number for item in buffer if item.page_number is not None), None),
            )
        )

    return [chunk for chunk in merged if chunk.content.strip()]
