from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends, Query, status

from app.ai.provider import ProviderError, get_embedder
from app.core.errors import NotFoundError
from app.core.security import CurrentUser, get_current_user, rate_limit
from app.modules.history import store
from app.schemas.common import decode_cursor, encode_cursor
from app.schemas.history import QuestionHistoryDetail, QuestionHistoryItem, QuestionHistoryPage

router = APIRouter(prefix="/ai/history", tags=["ai tutor"])
search_rate_limit = rate_limit("history", lambda s: 60)

PREVIEW_CHARS = 200


def _item(r: dict[str, Any]) -> QuestionHistoryItem:
    a = r["answer"]
    # When the notes didn't cover the question, the explanation is the answer worth previewing (as AnswerCard shows it).
    uncovered = not (a.get("grounded") or a.get("citations") or a.get("web_sources") or a.get("past_questions"))
    text = (uncovered and a.get("general_explanation")) or a.get("answer") or ""
    return QuestionHistoryItem(
        id=r["id"], question=r["question"], topic_id=r["topic_id"], topic_title=r["topic_title"],
        section=r["section"], created_at=r["created_at"], grounded=bool(a.get("grounded")),
        answer_preview=text if len(text) <= PREVIEW_CHARS else text[:PREVIEW_CHARS].rstrip() + "…",
        sources=list(dict.fromkeys(c["document_title"] for c in a.get("citations", []))),
    )


@router.get("", response_model=QuestionHistoryPage, dependencies=[Depends(search_rate_limit)])
async def list_history(q: str | None = Query(default=None, max_length=200), cursor: str | None = None,
                       limit: int = Query(default=20, ge=1, le=50),
                       user: CurrentUser = Depends(get_current_user)) -> QuestionHistoryPage:
    """The learner's past questions, newest first. With `q`, `items` contain every word of it (in the question, the
    answer or the source titles) and `related` are questions close to it in meaning."""
    if not store.enabled():
        return QuestionHistoryPage(enabled=False, items=[], related=[])
    before = decode_cursor(cursor)
    words = (q or "").split()[:12]
    vec = None
    if len("".join(words)) >= 3 and before is None:
        try:
            [vec] = await get_embedder().embed([" ".join(words)], "query")
        except ProviderError:
            vec = None  # word search still works
    rows, related = await store.page(user.id, words=words, before=before, limit=limit + 1, embedding=vec)
    more, rows = len(rows) > limit, rows[:limit]
    return QuestionHistoryPage(
        enabled=True, items=[_item(r) for r in rows], related=[_item(r) for r in related],
        next_cursor=encode_cursor(rows[-1]["created_at"], rows[-1]["id"]) if more else None,
    )


@router.get("/{question_id}", response_model=QuestionHistoryDetail)
async def get_history_item(question_id: uuid.UUID,
                           user: CurrentUser = Depends(get_current_user)) -> QuestionHistoryDetail:
    row = await store.get(user.id, question_id) if store.enabled() else None
    if row is None:
        raise NotFoundError("This question doesn't exist or access is denied.")
    return QuestionHistoryDetail(**_item(row).model_dump(), answer={**row["answer"], "history_id": row["id"]})


@router.delete("/{question_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_history_item(question_id: uuid.UUID, user: CurrentUser = Depends(get_current_user)) -> None:
    if not store.enabled() or not await store.delete(user.id, question_id):
        raise NotFoundError("This question doesn't exist or access is denied.")


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
async def clear_history(user: CurrentUser = Depends(get_current_user)) -> None:
    await store.delete_all(user.id)
