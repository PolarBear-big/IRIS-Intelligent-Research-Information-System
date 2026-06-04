from fastapi import APIRouter, status

from app.domain.knowledge_base import (
    DocumentCreate,
    DocumentDetail,
    DocumentUpdate,
    LibraryCreate,
    LibraryDetail,
    LibrarySummary,
    LibraryUpdate,
)
from app.services.knowledge_base import (
    create_document,
    create_library,
    delete_document,
    delete_library,
    get_document,
    get_library,
    list_libraries,
    update_document,
    update_library,
)

router = APIRouter(prefix="/libraries", tags=["libraries"])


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


@router.delete(
    "/{library_id}/documents/{document_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_document_item(library_id: int, document_id: int) -> None:
    delete_document(library_id, document_id)
