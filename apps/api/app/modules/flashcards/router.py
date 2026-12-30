from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy import case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.prompts import FLASHCARDS_V1, untrusted_block
from app.ai.schemas import FlashcardSetDraft
from app.ai.validators import generate_structured
from app.core.config import get_settings
from app.core.errors import ConflictError
from app.core.security import CurrentUser, ai_rate_limit, get_current_user, get_db
from app.models import Document, DocumentChunk, Flashcard, FlashcardReview, Lesson, Profile, RoadmapTopic
from app.modules.common import get_owned, screen_text
from app.schemas.flashcards import (
    DueQueueOut,
    FlashcardCreate,
    FlashcardGenerate,
    FlashcardOut,
    FlashcardUpdate,
    ReviewIn,
    ReviewLogOut,
    ReviewResultOut,
)
from app.services.scheduler import CardState, preview_intervals, review

router = APIRouter(prefix="/flashcards", tags=["flashcards"])


def _state(c: Flashcard) -> CardState:
    return CardState(state=c.state, interval_days=float(c.interval_days or 0), stability=c.stability,
                     difficulty=c.difficulty, ease_factor=float(c.ease_factor), repetitions=c.repetitions,
                     lapses=c.lapses, last_reviewed_at=c.last_reviewed_at, due_at=c.due_at)


def _out(c: Flashcard, now: datetime | None = None) -> FlashcardOut:
    s = get_settings()
    out = FlashcardOut.model_validate(c)
    out.interval_days = float(c.interval_days or 0)
    out.next_intervals = preview_intervals(_state(c), now or datetime.now(UTC), s.flashcard_scheduler,
                                           s.fsrs_desired_retention)
    return out


@router.post("", response_model=FlashcardOut, status_code=status.HTTP_201_CREATED)
async def create_card(body: FlashcardCreate, user: CurrentUser = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)) -> FlashcardOut:
    if body.topic_id:
        await get_owned(db, RoadmapTopic, body.topic_id, user.id, what="topic")
    c = Flashcard(user_id=user.id, origin="user", **body.model_dump())
    db.add(c)
    await db.flush()
    await db.refresh(c)
    return _out(c)


@router.post("/generate", response_model=list[FlashcardOut], status_code=status.HTTP_201_CREATED,
             dependencies=[Depends(ai_rate_limit)])
async def generate_cards(body: FlashcardGenerate, user: CurrentUser = Depends(get_current_user),
                         db: AsyncSession = Depends(get_db)) -> list[FlashcardOut]:
    """Generate cards from a lesson, a topic's latest lesson, or a document. Cards are saved as editable
    learner cards (origin=generated)."""
    topic_id = body.topic_id
    material, deck, doc_id = "", "General", None
    language = body.language
    if body.lesson_id:
        lesson = await get_owned(db, Lesson, body.lesson_id, user.id, what="lesson")
        topic_id = lesson.topic_id
        material = _lesson_text(lesson.content)
        language = language or lesson.language
    elif body.topic_id:
        await get_owned(db, RoadmapTopic, body.topic_id, user.id, what="topic")
        lesson = (await db.execute(select(Lesson).where(Lesson.topic_id == body.topic_id)
                                   .order_by(Lesson.created_at.desc()).limit(1))).scalar_one_or_none()
        if lesson is None:
            raise ConflictError("Open this topic's lesson first, then make flashcards from it.",
                                code="LESSON_REQUIRED")
        material = _lesson_text(lesson.content)
        language = language or lesson.language
    if body.document_id:
        doc = await get_owned(db, Document, body.document_id, user.id, what="document")
        if doc.status not in ("ready", "partial"):
            raise ConflictError("This source is still being processed.", code="DOCUMENT_NOT_READY")
        chunks = (await db.execute(select(DocumentChunk.content).where(DocumentChunk.document_id == doc.id)
                                   .order_by(DocumentChunk.chunk_index).limit(16))).scalars().all()
        if not chunks and not material:  # e.g. a video saved as a link, without its transcript
            raise ConflictError("There's no text in this source to make flashcards from.", code="DOCUMENT_HAS_NO_TEXT")
        material += "\n\n" + "\n\n".join(chunks)
        deck, doc_id = doc.title[:120], doc.id
    if topic_id:
        deck = (await db.execute(select(RoadmapTopic.title).where(RoadmapTopic.id == topic_id))).scalar_one()[:120]
    from app.schemas.profile import format_learner_context

    profile = (await db.execute(select(Profile).where(Profile.id == user.id))).scalar_one_or_none()
    if language is None:
        language = profile.preferred_language if profile else "en"
    learner_lines = format_learner_context(profile.preferences) if profile else []
    # Asking again must bring new cards, so the cards this source or topic already has are listed and never repeated.
    same_source = [c for c in (doc_id and Flashcard.document_id == doc_id, topic_id and Flashcard.topic_id == topic_id)
                   if c is not None]
    have = (await db.execute(select(Flashcard.front).where(Flashcard.user_id == user.id, or_(*same_source))
                             .order_by(Flashcard.created_at.desc()))).scalars().all()
    existing = [untrusted_block("existing_cards", "\n".join(f"- {f[:200]}" for f in have[:60]))] if have else []
    ctx = "\n".join([f"Number of cards: {body.count}", *learner_lines, *existing,
                     untrusted_block("study_material", material[:24000])])
    gen = await generate_structured(FLASHCARDS_V1.render(context=ctx, language=language), FlashcardSetDraft,
                                    user_id=user.id, context={"topic_title": deck, "count": body.count})
    seen = {_same(f) for f in have}
    new = []
    for c in gen.data.cards:
        if _same(c.front) not in seen:
            seen.add(_same(c.front))
            new.append(c)
    if not new:
        raise ConflictError("You already have cards for this. We couldn't find anything new to add." if have
                            else "We couldn't find anything here to make flashcards from.", code="NO_NEW_CARDS")
    cards = [Flashcard(user_id=user.id, topic_id=topic_id, document_id=doc_id, deck=deck, front=c.front,
                       back=c.back, language=language, origin="generated") for c in new[:body.count]]
    db.add_all(cards)
    await db.flush()
    for c in cards:
        await db.refresh(c)
    return [_out(c) for c in cards]


def _same(front: str) -> str:
    """Fronts that differ only in case or spacing are the same card."""
    return " ".join(front.split()).casefold()


def _lesson_text(content: dict) -> str:
    parts = [content.get("title", "")]
    parts += [f"{s.get('heading')}\n{s.get('body')}" for s in content.get("sections", [])]
    parts += [f"{t.get('term')}: {t.get('definition')}" for t in content.get("key_terms", [])]
    parts.append(content.get("summary", ""))
    return "\n\n".join(p for p in parts if p)


@router.get("", response_model=list[FlashcardOut])
async def list_cards(deck: str | None = None, topic_id: uuid.UUID | None = None,
                     limit: int = Query(default=50, ge=1, le=200), offset: int = Query(default=0, ge=0),
                     user: CurrentUser = Depends(get_current_user),
                     db: AsyncSession = Depends(get_db)) -> list[FlashcardOut]:
    stmt = select(Flashcard).where(Flashcard.user_id == user.id)
    if deck:
        stmt = stmt.where(Flashcard.deck == deck)
    if topic_id:
        stmt = stmt.where(Flashcard.topic_id == topic_id)
    rows = (await db.execute(stmt.order_by(Flashcard.created_at.desc()).offset(offset).limit(limit))).scalars()
    now = datetime.now(UTC)
    return [_out(c, now) for c in rows]


@router.get("/due", response_model=DueQueueOut)
async def due_queue(limit: int = Query(default=20, ge=1, le=100), new_limit: int = Query(default=10, ge=0, le=50),
                    user: CurrentUser = Depends(get_current_user),
                    db: AsyncSession = Depends(get_db)) -> DueQueueOut:
    """Prioritised review queue: overdue reviews first (most overdue first), then new cards."""
    now = datetime.now(UTC)
    base = select(Flashcard).where(Flashcard.user_id == user.id, Flashcard.suspended.is_(False),
                                   Flashcard.due_at <= now)
    reviews = (await db.execute(base.where(Flashcard.state != "new").order_by(
        case((Flashcard.state.in_(("learning", "relearning")), 0), else_=1), Flashcard.due_at).limit(limit)
    )).scalars().all()
    news = (await db.execute(base.where(Flashcard.state == "new").order_by(Flashcard.created_at)
                             .limit(max(0, min(new_limit, limit - len(reviews)))))).scalars().all()
    counts = (await db.execute(select(
        func.count().filter(Flashcard.state != "new"), func.count().filter(Flashcard.state == "new")
    ).where(Flashcard.user_id == user.id, Flashcard.suspended.is_(False), Flashcard.due_at <= now))).one()
    return DueQueueOut(items=[_out(c, now) for c in [*reviews, *news]], due_count=counts[0], new_count=counts[1])


@router.get("/{card_id}", response_model=FlashcardOut)
async def get_card(card_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                   db: AsyncSession = Depends(get_db)) -> FlashcardOut:
    return _out(await get_owned(db, Flashcard, card_id, user.id, what="flashcard"))


@router.patch("/{card_id}", response_model=FlashcardOut)
async def update_card(card_id: uuid.UUID, body: FlashcardUpdate, user: CurrentUser = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)) -> FlashcardOut:
    c = await get_owned(db, Flashcard, card_id, user.id, lock=True, what="flashcard")
    await screen_text(user, "flashcard", body.front, body.back)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(c, k, v)
    await db.flush()
    await db.refresh(c)
    return _out(c)


@router.delete("/{card_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_card(card_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)) -> Response:
    c = await get_owned(db, Flashcard, card_id, user.id, what="flashcard")
    await db.delete(c)
    await db.flush()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{card_id}/review", response_model=ReviewResultOut)
async def review_card(card_id: uuid.UUID, body: ReviewIn, user: CurrentUser = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)) -> ReviewResultOut:
    """Record a recall rating (Again / Hard / Good / Easy). The scheduler state, the next due date and an
    append-only review log row are written in one transaction."""
    s = get_settings()
    c = await get_owned(db, Flashcard, card_id, user.id, lock=True, what="flashcard")
    now = datetime.now(UTC)
    at = body.reviewed_at or now
    if at.tzinfo is None:
        at = at.replace(tzinfo=UTC)
    at = min(at, now)  # never trust a future client clock
    if c.last_reviewed_at and at < c.last_reviewed_at:
        at = c.last_reviewed_at + timedelta(seconds=1)
    before = _state(c)
    after = review(before, body.rating, at, s.flashcard_scheduler, s.fsrs_desired_retention)
    c.state = after.state
    c.interval_days = Decimal(str(after.interval_days))
    c.stability = after.stability
    c.difficulty = after.difficulty
    c.ease_factor = Decimal(str(after.ease_factor))
    c.repetitions = after.repetitions
    c.lapses = after.lapses
    c.last_reviewed_at = after.last_reviewed_at
    c.due_at = after.due_at
    log = FlashcardReview(flashcard_id=c.id, user_id=user.id, rating=body.rating, scheduler=s.flashcard_scheduler,
                          reviewed_at=at, prev_interval_days=Decimal(str(before.interval_days)),
                          interval_days=Decimal(str(after.interval_days)), due_at=after.due_at,
                          state_before=before.as_dict(), state_after=after.as_dict())
    db.add(log)
    await db.flush()
    await db.refresh(c)
    return ReviewResultOut(card=_out(c, now), review_id=log.id, rating=body.rating,
                           interval_days=after.interval_days, next_due_at=after.due_at)


@router.get("/{card_id}/reviews", response_model=list[ReviewLogOut])
async def review_history(card_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                         db: AsyncSession = Depends(get_db)) -> list[FlashcardReview]:
    await get_owned(db, Flashcard, card_id, user.id, what="flashcard")
    return list((await db.execute(select(FlashcardReview).where(
        FlashcardReview.flashcard_id == card_id, FlashcardReview.user_id == user.id
    ).order_by(FlashcardReview.reviewed_at.desc()))).scalars().all())
