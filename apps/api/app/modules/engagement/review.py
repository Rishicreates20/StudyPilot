"""Spaced review of missed quiz questions.

Every question a learner gets wrong becomes a review card in the "Missed questions" deck, scheduled by the same
FSRS / SM-2 scheduler as every other card. The card is due straight away. Missing the same question again
(for example on a retake) brings its card back to the front of the queue instead of making a duplicate.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Assessment, Flashcard, Profile, Question

DECK = "Missed questions"
_FRONT_MAX = 2000
_BACK_MAX = 4000


def _clip(s: str, n: int) -> str:
    s = s.strip()
    return s if len(s) <= n else s[: n - 1].rstrip() + "…"


def card_text(q: Question, key: dict[str, Any], explanation: str) -> tuple[str, str]:
    """Front: the question (with its options, so it can be answered from memory). Back: the answer and why."""
    front = q.prompt
    answer = ""
    if q.type == "mcq":
        letters = "ABCDEFGHIJ"
        opts = q.options or []
        front += "\n\n" + "\n".join(f"{letters[i]}. {o.get('text', '')}" for i, o in enumerate(opts[:10]))
        for i, o in enumerate(opts[:10]):
            if o.get("id") == key.get("option_id"):
                answer = f"{letters[i]}. {o.get('text', '')}"
    elif q.type == "true_false":
        front += "\n\nTrue or false?"
        answer = "True" if key.get("value") else "False"
    else:
        accepted = key.get("accepted_answers") or []
        answer = accepted[0] if accepted else ""
    back = f"Answer: {answer}" if answer else ""
    if explanation:
        back = f"{back}\n\n{explanation}" if back else explanation
    return _clip(front, _FRONT_MAX), _clip(back or "See the lesson for this topic.", _BACK_MAX)


async def wants_review_cards(db: AsyncSession, user_id: uuid.UUID) -> bool:
    prefs = (await db.execute(select(Profile.preferences).where(Profile.id == user_id))).scalar_one_or_none() or {}
    return bool(prefs.get("review_missed_questions", True))


async def add_missed_questions(db: AsyncSession, user_id: uuid.UUID, assessment: Assessment,
                               missed: list[tuple[Question, dict[str, Any], str]], now: datetime) -> int:
    """Create or reschedule one card per missed question. Returns how many cards are now waiting for review."""
    if not missed:
        return 0
    ids = [q.id for q, _, _ in missed]
    existing = {c.source_question_id: c for c in (await db.execute(select(Flashcard).where(
        Flashcard.user_id == user_id, Flashcard.source_question_id.in_(ids)))).scalars().all()}
    n = 0
    for q, key, explanation in missed:
        card = existing.get(q.id)
        if card is not None:
            if card.suspended:
                continue  # the learner chose to drop this card; respect that
            if card.due_at > now:
                card.due_at = now
            n += 1
            continue
        front, back = card_text(q, key, explanation)
        db.add(Flashcard(user_id=user_id, topic_id=assessment.topic_id, deck=DECK, front=front, back=back,
                         language=assessment.language, origin="quiz_miss", source_question_id=q.id, due_at=now))
        n += 1
    await db.flush()
    return n
