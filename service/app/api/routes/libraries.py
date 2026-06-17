import json

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status

from app.domain.knowledge_base import (
    ChunkLabel,
    ChunkRecord,
    ChunkUpdate,
    ChunkingOptions,
    ChunkingStrategyDescriptor,
    DocumentCreate,
    DocumentDetail,
    DocumentSettingsUpdate,
    DocumentSummary,
    DocumentUpdate,
    GraphTopicCloneRequest,
    GraphResearchDirectionList,
    GraphTopicClonePreview,
    GraphTopicCloneResult,
    GraphTopicDocumentPackage,
    KnowledgeGraphSnapshot,
    LibraryCreate,
    LibraryDetail,
    LibrarySummary,
    LibraryUpdate,
    PublicGraphAnalytics,
    SourceFormat,
)
from app.services.chunking import get_chunking_strategy_descriptors
from app.services.document_ingest import parse_pdf_upload
from app.services.knowledge_base import (
    build_public_knowledge_graph,
    clone_public_topic_documents,
    create_document,
    create_library,
    create_parsed_document,
    delete_chunk,
    delete_document,
    delete_library,
    get_document,
    get_public_graph_analytics,
    get_library,
    list_public_research_directions,
    list_public_topic_documents,
    list_libraries,
    preview_public_topic_clone,
    update_chunk,
    update_document_settings,
    update_document,
    update_library,
)

router = APIRouter(prefix="/libraries", tags=["libraries"])


def _parse_chunking_options(value: str | None) -> ChunkingOptions | None:
    if value is None or not value.strip():
        return None

    try:
        payload = json.loads(value)
        return ChunkingOptions.model_validate(payload)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid chunking_options payload.",
        ) from exc


@router.get("/chunking/options", response_model=list[ChunkingStrategyDescriptor])
def list_chunking_options() -> list[ChunkingStrategyDescriptor]:
    return get_chunking_strategy_descriptors()


@router.get("/graph/public", response_model=KnowledgeGraphSnapshot)
def get_public_knowledge_graph_item() -> KnowledgeGraphSnapshot:
    return build_public_knowledge_graph()


@router.get("/graph/public/directions", response_model=GraphResearchDirectionList)
def get_public_research_direction_items() -> GraphResearchDirectionList:
    return list_public_research_directions()


@router.get("/graph/public/analytics", response_model=PublicGraphAnalytics)
def get_public_graph_analytics_item() -> PublicGraphAnalytics:
    return get_public_graph_analytics()


@router.get("/graph/public/topics/{topic_id}/documents", response_model=GraphTopicDocumentPackage)
def get_public_graph_topic_documents_item(topic_id: str) -> GraphTopicDocumentPackage:
    return list_public_topic_documents(topic_id)


@router.post("/graph/public/topics/{topic_id}/clone", response_model=GraphTopicCloneResult)
def clone_public_graph_topic_item(
    topic_id: str,
    payload: GraphTopicCloneRequest,
) -> GraphTopicCloneResult:
    return clone_public_topic_documents(
        topic_id,
        payload.library_id,
        payload.document_ids,
        payload.strategy,
    )


@router.post("/graph/public/topics/{topic_id}/clone-preview", response_model=GraphTopicClonePreview)
def preview_public_graph_topic_clone_item(
    topic_id: str,
    payload: GraphTopicCloneRequest,
) -> GraphTopicClonePreview:
    return preview_public_topic_clone(
        topic_id,
        payload.library_id,
        payload.document_ids,
        payload.strategy,
    )


@router.get("", response_model=list[LibrarySummary])
def list_library_items() -> list[LibrarySummary]:
    return list_libraries()


@router.post("", response_model=LibrarySummary, status_code=status.HTTP_201_CREATED)
def create_library_item(payload: LibraryCreate) -> LibrarySummary:
    return create_library(payload)


@router.get("/{library_id}", response_model=LibraryDetail)
def get_library_item(library_id: int) -> LibraryDetail:
    return get_library(library_id)


@router.put("/{library_id}", response_model=LibrarySummary)
def update_library_item(library_id: int, payload: LibraryUpdate) -> LibrarySummary:
    return update_library(library_id, payload)


@router.delete("/{library_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_library_item(library_id: int) -> None:
    delete_library(library_id)


@router.post(
    "/{library_id}/documents",
    response_model=DocumentDetail,
    status_code=status.HTTP_201_CREATED,
)
def create_document_item(library_id: int, payload: DocumentCreate) -> DocumentDetail:
    return create_document(library_id, payload)


@router.post(
    "/{library_id}/documents/import-pdf",
    response_model=DocumentDetail,
    status_code=status.HTTP_201_CREATED,
)
async def import_pdf_document_item(
    library_id: int,
    file: UploadFile = File(...),
    label: ChunkLabel = Form(default=ChunkLabel.source),
    chunking_options: str | None = Form(default=None),
) -> DocumentDetail:
    parsed_document = await parse_pdf_upload(file)
    return create_parsed_document(
        library_id,
        label,
        SourceFormat.pdf,
        parsed_document,
        _parse_chunking_options(chunking_options),
    )


@router.get("/{library_id}/documents/{document_id}", response_model=DocumentDetail)
def get_document_item(library_id: int, document_id: int) -> DocumentDetail:
    return get_document(library_id, document_id)


@router.put("/{library_id}/documents/{document_id}", response_model=DocumentDetail)
def update_document_item(
    library_id: int,
    document_id: int,
    payload: DocumentUpdate,
) -> DocumentDetail:
    return update_document(library_id, document_id, payload)


@router.patch(
    "/{library_id}/documents/{document_id}/settings",
    response_model=DocumentSummary,
)
def update_document_settings_item(
    library_id: int,
    document_id: int,
    payload: DocumentSettingsUpdate,
) -> DocumentSummary:
    return update_document_settings(library_id, document_id, payload)


@router.delete(
    "/{library_id}/documents/{document_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_document_item(library_id: int, document_id: int) -> None:
    delete_document(library_id, document_id)


@router.patch(
    "/{library_id}/documents/{document_id}/chunks/{chunk_id}",
    response_model=ChunkRecord,
)
def update_chunk_item(
    library_id: int,
    document_id: int,
    chunk_id: int,
    payload: ChunkUpdate,
) -> ChunkRecord:
    return update_chunk(library_id, document_id, chunk_id, payload)


@router.delete(
    "/{library_id}/documents/{document_id}/chunks/{chunk_id}",
    response_model=DocumentDetail,
)
def delete_chunk_item(
    library_id: int,
    document_id: int,
    chunk_id: int,
) -> DocumentDetail:
    return delete_chunk(library_id, document_id, chunk_id)
