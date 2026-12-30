"""The live tutor: a chat beside each lesson, each set of notes and the Vault."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse

from app.core.errors import ValidationFailed
from app.core.security import CurrentUser, ensure_profile, get_current_user, tutor_rate_limit
from app.modules.common import screen_text
from app.modules.history import store
from app.modules.tutor.service import prepare, reply, thread_key
from app.schemas.tutor import TutorMessageIn, TutorThread, TutorTurn

router = APIRouter(prefix="/ai/tutor", tags=["ai tutor"])
THREAD_TURNS = 30


@router.post("/messages", dependencies=[Depends(tutor_rate_limit)], response_class=StreamingResponse, responses={
    200: {"content": {"text/event-stream": {"schema": {"type": "string"}}},
          "description": "Server-sent events: `searching` {} if it searches the web, `token` {text} while the tutor "
                         "writes, then `done` {history_id, unsaved, citations, web_status, web_sources}, or `error` "
                         "{code, message, retryable}."}})
async def send_message(body: TutorMessageIn, user: CurrentUser = Depends(get_current_user)) -> StreamingResponse:
    """Ask the tutor. It knows the lesson or notes on screen, the learner's documents, this chat so far and what they
    asked before, and it answers as a stream. Close the connection to stop it."""
    await ensure_profile(user)  # what the screening records refers to it
    await screen_text(user, "tutor", body.message, body.quote)
    turn = await prepare(body, user.id)
    return StreamingResponse(reply(turn), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"})


@router.get("/messages", response_model=TutorThread)
async def get_thread(topic_id: uuid.UUID | None = None, document_id: uuid.UUID | None = None,
                     user: CurrentUser = Depends(get_current_user)) -> TutorThread:
    """The chat so far, oldest first: a topic's, a document's, or the Vault's when neither is given."""
    if topic_id and document_id:
        raise ValidationFailed("Send topic_id or document_id, not both.")
    if not store.enabled():
        return TutorThread(enabled=False, turns=[])
    rows = await store.thread(user.id, thread_key(topic_id, document_id), THREAD_TURNS)
    return TutorThread(enabled=True, turns=[TutorTurn(
        id=r["id"], question=r["question"], quote=r["answer"].get("quote"), answer=r["answer"]["answer"],
        citations=r["answer"].get("citations", []), web_status=r["answer"].get("web_status", "off"),
        web_sources=r["answer"].get("web_sources", []), created_at=r["created_at"]) for r in rows])
