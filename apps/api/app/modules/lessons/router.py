from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, Query, status
from fastapi.responses import JSONResponse
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.prompts import LESSON_V1, untrusted_block
from app.ai.schemas import LessonContent
from app.ai.validators import generate_structured
from app.core.errors import NotFoundError, ValidationFailed
from app.core.security import CurrentUser, ai_rate_limit, get_current_user, get_db
from app.models import (
    Document,
    Goal,
    Lesson,
    Profile,
    Roadmap,
    RoadmapModule,
    RoadmapTopic,
    StudySession,
    TopicMastery,
)
from app.modules.common import (
    IdempotencyHeader,
    get_owned,
    idempotency_lookup,
    idempotency_release,
    idempotency_store,
)
from app.modules.rag.service import hits_context, retrieve
from app.schemas.lessons import (
    LessonGenerate,
    LessonOut,
    LessonVersionOut,
    StudySessionCreate,
    StudySessionOut,
)

router = APIRouter(tags=["lessons"])


def _out(lesson: Lesson) -> LessonOut:
    return LessonOut(
        id=lesson.id, topic_id=lesson.topic_id, version=lesson.version, mode=lesson.mode,
        language=lesson.language, content=lesson.content, source_document_ids=lesson.source_document_ids,
        generation=lesson.model_metadata, created_at=lesson.created_at,
    )


@router.post("/lessons/generate", response_model=LessonOut, status_code=status.HTTP_201_CREATED,
             dependencies=[Depends(ai_rate_limit)])
async def generate_lesson(body: LessonGenerate, user: CurrentUser = Depends(get_current_user),
                          db: AsyncSession = Depends(get_db),
                          idempotency_key: str | None = IdempotencyHeader) -> LessonOut | JSONResponse:
    """Generate (or return the latest) lesson for a topic in a depth mode. Set `regenerate` to create a new
    version; earlier versions are kept."""
    topic = await get_owned(db, RoadmapTopic, body.topic_id, user.id, what="topic")
    roadmap = (await db.execute(select(Roadmap).where(Roadmap.id == topic.roadmap_id))).scalar_one()
    goal = (await db.execute(select(Goal).where(Goal.id == roadmap.goal_id))).scalar_one()
    profile = (await db.execute(select(Profile).where(Profile.id == user.id))).scalar_one()
    language = body.language or goal.preferred_language or profile.preferred_language

    latest = (await db.execute(
        select(Lesson).where(Lesson.topic_id == topic.id, Lesson.mode == body.mode, Lesson.language == language)
        .order_by(Lesson.version.desc()).limit(1)
    )).scalar_one_or_none()
    if latest and not body.regenerate:
        return _out(latest)

    endpoint = "lessons.generate"
    replay = await idempotency_lookup(db, user.id, endpoint, idempotency_key, body.model_dump(mode="json"))
    if replay:
        return JSONResponse(replay, status_code=201)
    try:
        lesson = await _generate(db, user.id, topic, roadmap, goal, profile, body, language,
                                 (latest.version if latest else 0) + 1)
    except Exception:
        await idempotency_release(user.id, endpoint, idempotency_key)
        raise
    out = _out(lesson)
    await idempotency_store(user.id, endpoint, idempotency_key, 201, out.model_dump(mode="json"))
    return out


async def _generate(db: AsyncSession, user_id: uuid.UUID, topic: RoadmapTopic, roadmap: Roadmap, goal: Goal,
                    profile: Profile, body: LessonGenerate, language: str, version: int) -> Lesson:
    module = (await db.execute(select(RoadmapModule).where(RoadmapModule.id == topic.module_id))).scalar_one()
    prereq_titles = []
    if topic.prerequisites:
        prereq_titles = list((await db.execute(select(RoadmapTopic.title).where(
            RoadmapTopic.id.in_(topic.prerequisites)))).scalars().all())
    mastery = (await db.execute(select(TopicMastery).where(TopicMastery.topic_id == topic.id))).scalar_one_or_none()

    doc_ids = list(body.document_ids)
    if doc_ids:
        owned = set((await db.execute(select(Document.id).where(
            Document.id.in_(doc_ids), Document.user_id == user_id))).scalars().all())
        if owned != set(doc_ids):
            raise NotFoundError("One of the selected documents does not exist or access is denied.")
    elif (profile.preferences or {}).get("use_my_documents_in_lessons", True):
        doc_ids = list((await db.execute(select(Document.id).where(
            Document.user_id == user_id, Document.goal_id == goal.id,
            Document.status.in_(("ready", "partial"))))).scalars().all())
    hits = []
    if doc_ids:
        hits = await retrieve(db, user_id=user_id, query=f"{topic.title}. {topic.objective}",
                              document_ids=doc_ids, top_k=6)

    from app.schemas.profile import format_learner_context

    ctx = [
        f"Goal: {untrusted_block('goal_title', goal.title)}",
        f"Module: {module.title}",
        f"Topic: {topic.title}",
        f"Objective: {topic.objective}",
        f"Difficulty: {topic.difficulty}; planned time: {topic.estimated_minutes} minutes",
        f"Prerequisites already covered: {', '.join(prereq_titles) or 'none'}",
        f"Learner level: {goal.current_level}",
        f"Depth mode: {body.mode}",
        *format_learner_context(profile.preferences),
        "Previous mastery evidence: "
        + (f"{float(mastery.mastery_score):.0f}/100 ({mastery.band})" if mastery else "none"),
    ]
    if hits:
        ctx.append("Source excerpts from the learner's own material:\n" + hits_context(hits))
    prompt = LESSON_V1.render(context="\n".join(ctx), language=language)
    gen = await generate_structured(prompt, LessonContent, user_id=user_id,
                                    context={"topic_title": topic.title, "mode": body.mode,
                                             "chunk_ids": [str(h.chunk_id) for h in hits]})
    content = gen.data.model_dump(mode="json")
    by_id = {str(h.chunk_id): h for h in hits}
    # Keep only citations that point at excerpts we actually supplied, enriched for display.
    content["citations"] = [
        {"chunk_id": c["chunk_id"], "note": c.get("note"), "document_id": str(by_id[c["chunk_id"]].document_id),
         "document_title": by_id[c["chunk_id"]].document_title, "page_number": by_id[c["chunk_id"]].page_number,
         "page_unit": by_id[c["chunk_id"]].page_unit}
        for c in content.get("citations", []) if c["chunk_id"] in by_id
    ]
    lesson = Lesson(topic_id=topic.id, user_id=user_id, version=version, mode=body.mode, language=language,
                    content=content, source_document_ids=sorted({h.document_id for h in hits}, key=str),
                    model_metadata=gen.metadata)
    db.add(lesson)
    await db.flush()
    await db.refresh(lesson)
    return lesson


@router.get("/topics/{topic_id}/lesson", response_model=LessonOut)
async def get_latest_lesson(
    topic_id: uuid.UUID,
    mode: Literal["simpler", "standard", "deep_dive"] = "standard",
    language: Literal["en", "hi", "or"] | None = None,
    user: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db),
) -> LessonOut:
    await get_owned(db, RoadmapTopic, topic_id, user.id, what="topic")
    stmt = select(Lesson).where(Lesson.topic_id == topic_id, Lesson.user_id == user.id, Lesson.mode == mode)
    if language:
        stmt = stmt.where(Lesson.language == language)
    lesson = (await db.execute(stmt.order_by(Lesson.created_at.desc(), Lesson.version.desc()).limit(1))
              ).scalar_one_or_none()
    if lesson is None:
        raise NotFoundError("No lesson yet for this topic. Generate one to start.", code="LESSON_NOT_FOUND")
    return _out(lesson)


@router.get("/topics/{topic_id}/lessons", response_model=list[LessonVersionOut])
async def list_lesson_versions(topic_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                               db: AsyncSession = Depends(get_db)) -> list[Lesson]:
    await get_owned(db, RoadmapTopic, topic_id, user.id, what="topic")
    return list((await db.execute(select(Lesson).where(Lesson.topic_id == topic_id, Lesson.user_id == user.id)
                                  .order_by(Lesson.created_at.desc()))).scalars().all())


@router.get("/lessons/{lesson_id}", response_model=LessonOut)
async def get_lesson(lesson_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                     db: AsyncSession = Depends(get_db)) -> LessonOut:
    return _out(await get_owned(db, Lesson, lesson_id, user.id, what="lesson"))


# ------------------------------------------------------------------------------------------ study sessions
@router.post("/study-sessions", response_model=StudySessionOut, status_code=status.HTTP_201_CREATED)
async def record_session(body: StudySessionCreate, user: CurrentUser = Depends(get_current_user),
                         db: AsyncSession = Depends(get_db)) -> StudySession:
    """Record a finished study session (e.g. from the lesson timer). Server-validated: owned topic/goal,
    ended after started, at most 12 hours, not in the future, no overlap with an existing session."""
    now = datetime.now(UTC)
    start, end = body.started_at, body.ended_at
    if start.tzinfo is None or end.tzinfo is None:
        raise ValidationFailed("Timestamps must include a time zone.",
                               details=[{"field": "started_at", "issue": "naive datetime"}])
    if end <= start:
        raise ValidationFailed("A session must end after it starts.",
                               details=[{"field": "ended_at", "issue": "before started_at"}])
    if end > now + timedelta(minutes=5) or end - start > timedelta(hours=12) or start < now - timedelta(days=30):
        raise ValidationFailed("This session's times aren't plausible.",
                               details=[{"field": "ended_at", "issue": "out of range"}])
    goal_id = body.goal_id
    if body.topic_id:
        topic = await get_owned(db, RoadmapTopic, body.topic_id, user.id, what="topic")
        goal_id = goal_id or (await db.execute(
            select(Roadmap.goal_id).where(Roadmap.id == topic.roadmap_id))).scalar_one()
    if goal_id:
        await get_owned(db, Goal, goal_id, user.id, what="goal")
    overlap = (await db.execute(select(func.count()).select_from(StudySession).where(
        StudySession.user_id == user.id, StudySession.started_at < end, StudySession.ended_at > start
    ))).scalar_one()
    if overlap:
        raise ValidationFailed("This session overlaps one you already recorded.", code="SESSION_OVERLAP")
    s = StudySession(user_id=user.id, topic_id=body.topic_id, goal_id=goal_id, activity_type=body.activity_type,
                     started_at=start, ended_at=end)
    db.add(s)
    await db.flush()
    await db.refresh(s)
    return s


@router.get("/study-sessions", response_model=list[StudySessionOut])
async def list_sessions(days: int = Query(default=7, ge=1, le=90), user: CurrentUser = Depends(get_current_user),
                        db: AsyncSession = Depends(get_db)) -> list[StudySession]:
    since = datetime.now(UTC) - timedelta(days=days)
    return list((await db.execute(select(StudySession).where(
        StudySession.user_id == user.id, StudySession.started_at >= since
    ).order_by(StudySession.started_at.desc()))).scalars().all())
