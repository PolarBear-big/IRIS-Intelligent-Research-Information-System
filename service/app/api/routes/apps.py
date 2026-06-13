from fastapi import APIRouter, status

from app.domain.application import (
    ApplicationCreate,
    ApplicationDetail,
    ApplicationDuplicateCreate,
    ApplicationSummary,
    ApplicationStatusUpdate,
    ApplicationUpdate,
    ChatReplyCreate,
    ChatReplyResult,
    ChatModelOption,
    ModelConnectionTestRequest,
    ModelConnectionTestResult,
    ConversationCreate,
    ConversationDetail,
    ConversationSummary,
    ConversationUpdate,
    MessageCreate,
    MessageRecord,
)
from app.services.applications import (
    append_message,
    reply_in_conversation,
    create_application,
    create_conversation,
    delete_application,
    delete_conversation,
    duplicate_application,
    get_application,
    get_conversation,
    list_chat_model_options,
    list_applications,
    list_conversations,
    test_model_connection,
    update_application_status,
    update_application,
    update_conversation,
)

router = APIRouter(prefix="/apps", tags=["apps"])


@router.get("", response_model=list[ApplicationSummary])
def list_application_items() -> list[ApplicationSummary]:
    return list_applications()


@router.get("/options/models", response_model=list[ChatModelOption])
def list_chat_model_option_items() -> list[ChatModelOption]:
    return list_chat_model_options()


@router.post("/test-connection", response_model=ModelConnectionTestResult)
def test_model_connection_item(payload: ModelConnectionTestRequest) -> ModelConnectionTestResult:
    return test_model_connection(payload)


@router.post("", response_model=ApplicationDetail, status_code=status.HTTP_201_CREATED)
def create_application_item(payload: ApplicationCreate) -> ApplicationDetail:
    return create_application(payload)


@router.get("/{app_id}", response_model=ApplicationDetail)
def get_application_item(app_id: int) -> ApplicationDetail:
    return get_application(app_id)


@router.put("/{app_id}", response_model=ApplicationDetail)
def update_application_item(app_id: int, payload: ApplicationUpdate) -> ApplicationDetail:
    return update_application(app_id, payload)


@router.patch("/{app_id}/status", response_model=ApplicationDetail)
def update_application_status_item(
    app_id: int,
    payload: ApplicationStatusUpdate,
) -> ApplicationDetail:
    return update_application_status(app_id, payload)


@router.post("/{app_id}/duplicate", response_model=ApplicationDetail, status_code=status.HTTP_201_CREATED)
def duplicate_application_item(
    app_id: int,
    payload: ApplicationDuplicateCreate,
) -> ApplicationDetail:
    return duplicate_application(app_id, payload)


@router.delete("/{app_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_application_item(app_id: int) -> None:
    delete_application(app_id)


@router.get("/{app_id}/conversations", response_model=list[ConversationSummary])
def list_conversation_items(app_id: int) -> list[ConversationSummary]:
    return list_conversations(app_id)


@router.post(
    "/{app_id}/conversations",
    response_model=ConversationDetail,
    status_code=status.HTTP_201_CREATED,
)
def create_conversation_item(app_id: int, payload: ConversationCreate) -> ConversationDetail:
    return create_conversation(app_id, payload)


@router.get("/conversations/{conversation_id}", response_model=ConversationDetail)
def get_conversation_item(conversation_id: int) -> ConversationDetail:
    return get_conversation(conversation_id)


@router.put("/conversations/{conversation_id}", response_model=ConversationDetail)
def update_conversation_item(
    conversation_id: int,
    payload: ConversationUpdate,
) -> ConversationDetail:
    return update_conversation(conversation_id, payload)


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation_item(conversation_id: int) -> None:
    delete_conversation(conversation_id)


@router.post(
    "/conversations/{conversation_id}/reply",
    response_model=ChatReplyResult,
    status_code=status.HTTP_201_CREATED,
)
def reply_in_conversation_item(
    conversation_id: int,
    payload: ChatReplyCreate,
) -> ChatReplyResult:
    return reply_in_conversation(conversation_id, payload)


@router.post(
    "/conversations/{conversation_id}/messages",
    response_model=MessageRecord,
    status_code=status.HTTP_201_CREATED,
)
def append_message_item(conversation_id: int, payload: MessageCreate) -> MessageRecord:
    return append_message(conversation_id, payload)
