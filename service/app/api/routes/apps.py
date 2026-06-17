from fastapi import APIRouter, Depends, status

from app.core.auth import get_current_user
from app.domain.auth import UserProfile

from app.domain.application import (
    ApplicationCreate,
    ApplicationDetail,
    ApplicationDuplicateCreate,
    ApplicationSummary,
    ApplicationStatusUpdate,
    ApplicationUpdate,
    AgentModeOption,
    ChatReplyCreate,
    ChatReplyRegenerateResult,
    ChatReplyResult,
    ChatTraceDetail,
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
    regenerate_last_reply,
    reply_in_conversation,
    create_application,
    create_conversation,
    delete_application,
    delete_conversation,
    duplicate_application,
    get_chat_trace_by_message,
    get_application,
    get_conversation,
    list_agent_mode_options,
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
def list_application_items(current_user: UserProfile = Depends(get_current_user)) -> list[ApplicationSummary]:
    return list_applications(current_user.id)


@router.get("/options/models", response_model=list[ChatModelOption])
def list_chat_model_option_items() -> list[ChatModelOption]:
    return list_chat_model_options()


@router.get("/options/agent-modes", response_model=list[AgentModeOption])
def list_agent_mode_option_items() -> list[AgentModeOption]:
    return list_agent_mode_options()


@router.post("/test-connection", response_model=ModelConnectionTestResult)
def test_model_connection_item(
    payload: ModelConnectionTestRequest,
    current_user: UserProfile = Depends(get_current_user),
) -> ModelConnectionTestResult:
    return test_model_connection(current_user.id, payload)


@router.post("", response_model=ApplicationDetail, status_code=status.HTTP_201_CREATED)
def create_application_item(
    payload: ApplicationCreate,
    current_user: UserProfile = Depends(get_current_user),
) -> ApplicationDetail:
    return create_application(current_user.id, payload)


@router.get("/{app_id}", response_model=ApplicationDetail)
def get_application_item(
    app_id: int,
    current_user: UserProfile = Depends(get_current_user),
) -> ApplicationDetail:
    return get_application(current_user.id, app_id)


@router.put("/{app_id}", response_model=ApplicationDetail)
def update_application_item(
    app_id: int,
    payload: ApplicationUpdate,
    current_user: UserProfile = Depends(get_current_user),
) -> ApplicationDetail:
    return update_application(current_user.id, app_id, payload)


@router.patch("/{app_id}/status", response_model=ApplicationDetail)
def update_application_status_item(
    app_id: int,
    payload: ApplicationStatusUpdate,
    current_user: UserProfile = Depends(get_current_user),
) -> ApplicationDetail:
    return update_application_status(current_user.id, app_id, payload)


@router.post("/{app_id}/duplicate", response_model=ApplicationDetail, status_code=status.HTTP_201_CREATED)
def duplicate_application_item(
    app_id: int,
    payload: ApplicationDuplicateCreate,
    current_user: UserProfile = Depends(get_current_user),
) -> ApplicationDetail:
    return duplicate_application(current_user.id, app_id, payload)


@router.delete("/{app_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_application_item(
    app_id: int,
    current_user: UserProfile = Depends(get_current_user),
) -> None:
    delete_application(current_user.id, app_id)


@router.get("/{app_id}/conversations", response_model=list[ConversationSummary])
def list_conversation_items(
    app_id: int,
    current_user: UserProfile = Depends(get_current_user),
) -> list[ConversationSummary]:
    return list_conversations(current_user.id, app_id)


@router.post(
    "/{app_id}/conversations",
    response_model=ConversationDetail,
    status_code=status.HTTP_201_CREATED,
)
def create_conversation_item(
    app_id: int,
    payload: ConversationCreate,
    current_user: UserProfile = Depends(get_current_user),
) -> ConversationDetail:
    return create_conversation(current_user.id, app_id, payload)


@router.get("/conversations/{conversation_id}", response_model=ConversationDetail)
def get_conversation_item(
    conversation_id: int,
    current_user: UserProfile = Depends(get_current_user),
) -> ConversationDetail:
    return get_conversation(current_user.id, conversation_id)


@router.put("/conversations/{conversation_id}", response_model=ConversationDetail)
def update_conversation_item(
    conversation_id: int,
    payload: ConversationUpdate,
    current_user: UserProfile = Depends(get_current_user),
) -> ConversationDetail:
    return update_conversation(current_user.id, conversation_id, payload)


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation_item(
    conversation_id: int,
    current_user: UserProfile = Depends(get_current_user),
) -> None:
    delete_conversation(current_user.id, conversation_id)


@router.post(
    "/conversations/{conversation_id}/regenerate-last-reply",
    response_model=ChatReplyRegenerateResult,
    status_code=status.HTTP_201_CREATED,
)
def regenerate_last_reply_item(
    conversation_id: int,
    current_user: UserProfile = Depends(get_current_user),
) -> ChatReplyRegenerateResult:
    return regenerate_last_reply(current_user.id, conversation_id)


@router.post(
    "/conversations/{conversation_id}/reply",
    response_model=ChatReplyResult,
    status_code=status.HTTP_201_CREATED,
)
def reply_in_conversation_item(
    conversation_id: int,
    payload: ChatReplyCreate,
    current_user: UserProfile = Depends(get_current_user),
) -> ChatReplyResult:
    return reply_in_conversation(current_user.id, conversation_id, payload)


@router.post(
    "/conversations/{conversation_id}/messages",
    response_model=MessageRecord,
    status_code=status.HTTP_201_CREATED,
)
def append_message_item(
    conversation_id: int,
    payload: MessageCreate,
    current_user: UserProfile = Depends(get_current_user),
) -> MessageRecord:
    return append_message(current_user.id, conversation_id, payload)


@router.get("/messages/{message_id}/trace", response_model=ChatTraceDetail)
def get_message_trace_item(
    message_id: int,
    current_user: UserProfile = Depends(get_current_user),
) -> ChatTraceDetail:
    return get_chat_trace_by_message(current_user.id, message_id)
