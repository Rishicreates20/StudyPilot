"""Syllabus and exam mapping (blueprint v1.1 P2): pick a built-in exam/board outline or add your own, link it to a
goal, and see which syllabus units the roadmap covers, which are weak and which are not covered at all."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import delete, func, or_, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, NotFoundError, ValidationFailed
from app.core.security import CurrentUser, get_current_user, get_db
from app.models import (
    Document,
    DocumentChunk,
    Goal,
    RoadmapModule,
    RoadmapTopic,
    Syllabus,
    SyllabusTopicOverride,
    SyllabusUnit,
    TopicMastery,
    UserResourceSave,
)
from app.modules.common import get_owned, screen_text
from app.modules.syllabus import matching
from app.schemas.study import (
    GoalSyllabusSet,
    MappedTopic,
    SyllabusCoverage,
    SyllabusCreate,
    SyllabusDetail,
    SyllabusLink,
    SyllabusSummary,
    SyllabusUnitOut,
    UnitCoverage,
    UnplacedTopic,
)

router = APIRouter(tags=["syllabus"])
MAX_SYLLABI = 30
DOC_CHAR_BUDGET = 20000


def _summary(s: Syllabus, unit_count: int) -> SyllabusSummary:
    return SyllabusSummary(id=s.id, title=s.title, exam=s.exam, kind=s.kind, source_note=s.source_note,
                           built_in=s.user_id is None, unit_count=unit_count, created_at=s.created_at)


async def _visible(db: AsyncSession, syllabus_id: uuid.UUID, user_id: uuid.UUID) -> Syllabus:
    s = (await db.execute(select(Syllabus).where(
        Syllabus.id == syllabus_id, or_(Syllabus.user_id.is_(None), Syllabus.user_id == user_id)))).scalar_one_or_none()
    if s is None:
        raise NotFoundError("That syllabus doesn't exist.")
    return s


async def _units(db: AsyncSession, syllabus_id: uuid.UUID) -> list[SyllabusUnit]:
    return list((await db.execute(select(SyllabusUnit).where(SyllabusUnit.syllabus_id == syllabus_id)
                                  .order_by(SyllabusUnit.position))).scalars())


def _unit_out(u: SyllabusUnit) -> SyllabusUnitOut:
    return SyllabusUnitOut(id=u.id, position=u.position, code=u.code, title=u.title, keywords=list(u.keywords or []))


async def _detail(db: AsyncSession, s: Syllabus) -> SyllabusDetail:
    units = await _units(db, s.id)
    return SyllabusDetail(**_summary(s, len(units)).model_dump(), units=[_unit_out(u) for u in units])


@router.get("/syllabi", response_model=list[SyllabusSummary])
async def list_syllabi(user: CurrentUser = Depends(get_current_user),
                       db: AsyncSession = Depends(get_db)) -> list[SyllabusSummary]:
    """Built-in exam and board outlines, then the learner's own."""
    counts = (select(SyllabusUnit.syllabus_id, func.count().label("n")).group_by(SyllabusUnit.syllabus_id)
              .subquery())
    rows = (await db.execute(
        select(Syllabus, func.coalesce(counts.c.n, 0)).outerjoin(counts, counts.c.syllabus_id == Syllabus.id)
        .where(or_(Syllabus.user_id.is_(None), Syllabus.user_id == user.id))
        .order_by(Syllabus.user_id.is_(None).desc(), Syllabus.title))).all()
    return [_summary(s, n) for s, n in rows]


@router.post("/syllabi", response_model=SyllabusDetail, status_code=status.HTTP_201_CREATED)
async def create_syllabus(body: SyllabusCreate, user: CurrentUser = Depends(get_current_user),
                          db: AsyncSession = Depends(get_db)) -> SyllabusDetail:
    """Add a syllabus by pasting it, from a Vault document, or as a structured list of units."""
    await screen_text(user, "syllabus", body.title, body.exam)
    n = (await db.execute(select(func.count()).select_from(Syllabus).where(Syllabus.user_id == user.id))).scalar_one()
    if n >= MAX_SYLLABI:
        raise ConflictError(f"You can keep up to {MAX_SYLLABI} syllabi. Delete one to add another.",
                            code="SYLLABUS_LIMIT")
    if body.units:
        parsed = [matching.ParsedUnit(title=u.title, code=u.code, keywords=[k[:80] for k in u.keywords if k.strip()])
                  for u in body.units]
    else:
        text = body.text or ""
        if body.document_id:
            doc = await get_owned(db, Document, body.document_id, user.id, what="document")
            if doc.status not in ("ready", "partial"):
                raise ConflictError("That document is still being read. Try again in a minute.",
                                    code="DOCUMENT_NOT_READY", retryable=True)
            chunks = (await db.execute(select(DocumentChunk.content).where(
                DocumentChunk.document_id == doc.id, DocumentChunk.user_id == user.id)
                .order_by(DocumentChunk.chunk_index))).scalars().all()
            text = "\n".join(chunks)[:DOC_CHAR_BUDGET]
        parsed = matching.parse_outline(text)
    if len(parsed) < 2:
        raise ValidationFailed("We couldn't find a list of units or chapters. Put one unit or chapter on each line.",
                               code="SYLLABUS_UNREADABLE")
    await screen_text(user, "syllabus", *(u.title for u in parsed))
    s = Syllabus(id=uuid.uuid4(), user_id=user.id, title=body.title, exam=body.exam, kind=body.kind)
    db.add(s)
    await db.flush()
    db.add_all([SyllabusUnit(syllabus_id=s.id, user_id=user.id, position=i, code=u.code, title=u.title,
                             keywords=u.keywords[: matching.MAX_KEYWORDS])
                for i, u in enumerate(parsed[: matching.MAX_UNITS])])
    await db.flush()
    await db.refresh(s)
    return await _detail(db, s)


@router.get("/syllabi/{syllabus_id}", response_model=SyllabusDetail)
async def get_syllabus(syllabus_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                       db: AsyncSession = Depends(get_db)) -> SyllabusDetail:
    return await _detail(db, await _visible(db, syllabus_id, user.id))


@router.delete("/syllabi/{syllabus_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_syllabus(syllabus_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                          db: AsyncSession = Depends(get_db)) -> Response:
    """Delete one of your own syllabi. Goals linked to it are unlinked; built-in outlines can't be deleted."""
    s = await get_owned(db, Syllabus, syllabus_id, user.id, what="syllabus")
    await db.delete(s)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ------------------------------------------------------------------------------------------- goal mapping
async def coverage(db: AsyncSession, user_id: uuid.UUID, goal: Goal) -> SyllabusCoverage:
    if goal.syllabus_id is None:
        raise NotFoundError("This goal has no syllabus yet.", code="SYLLABUS_NOT_SET")
    s = await _visible(db, goal.syllabus_id, user_id)
    units = await _units(db, s.id)
    topics: list = []
    if goal.active_roadmap_id:
        topics = list((await db.execute(
            select(RoadmapTopic, TopicMastery.band, TopicMastery.mastery_score)
            .join(RoadmapModule, RoadmapModule.id == RoadmapTopic.module_id)
            .outerjoin(TopicMastery, (TopicMastery.topic_id == RoadmapTopic.id) & (TopicMastery.user_id == user_id))
            .where(RoadmapTopic.roadmap_id == goal.active_roadmap_id, RoadmapTopic.user_id == user_id)
            .order_by(RoadmapModule.position, RoadmapTopic.position))).all())
    by_topic = {t.id: (t, band or "not-assessed", score) for t, band, score in topics}
    auto = matching.match([(u.id, u.title, list(u.keywords or [])) for u in units],
                          [(t.id, t.title, t.objective or "") for t, _, _ in topics])
    overrides = (await db.execute(select(SyllabusTopicOverride).where(
        SyllabusTopicOverride.user_id == user_id, SyllabusTopicOverride.unit_id.in_([u.id for u in units]),
        SyllabusTopicOverride.topic_id.in_(list(by_topic) or [uuid.uuid4()])))).scalars().all()
    rejected = {(o.unit_id, o.topic_id) for o in overrides if o.method == "rejected"}
    manual = [(o.unit_id, o.topic_id) for o in overrides if o.method == "manual"]

    saves: dict[uuid.UUID, set[uuid.UUID]] = {}
    if by_topic:
        for tid, rid in (await db.execute(select(UserResourceSave.topic_id, UserResourceSave.resource_id).where(
                UserResourceSave.user_id == user_id, UserResourceSave.topic_id.in_(list(by_topic))))).all():
            saves.setdefault(tid, set()).add(rid)

    placed: set[uuid.UUID] = set()
    out: list[UnitCoverage] = []
    for u in units:
        mapped: dict[uuid.UUID, tuple[str, float]] = {}
        for tid, sc in auto.get(u.id, []):
            if (u.id, tid) not in rejected:
                mapped[tid] = ("auto", sc)  # type: ignore[index]
        for uid, tid in manual:
            if uid == u.id:
                mapped[tid] = ("manual", 1.0)
        items: list[MappedTopic] = []
        for tid, (how, sc) in mapped.items():
            t, band, mscore = by_topic[tid]
            placed.add(tid)
            items.append(MappedTopic(topic_id=tid, title=t.title, status=t.status, band=band,
                                     mastery_score=float(mscore) if mscore is not None and band != "not-assessed"
                                     else None, match=how, score=sc))
        order = {tid: i for i, tid in enumerate(by_topic)}
        items.sort(key=lambda m: order[m.topic_id])
        if not items:
            st = "unmatched"
        elif all(m.status == "completed" for m in items):
            st = "completed"
        elif any(m.status in ("completed", "active") for m in items):
            st = "in_progress"
        else:
            st = "planned"
        assessed = [m.mastery_score for m in items if m.mastery_score is not None]
        out.append(UnitCoverage(
            unit=_unit_out(u), status=st, weak=any(m.band == "developing" for m in items),
            mastery_score=round(sum(assessed) / len(assessed), 1) if assessed else None, topics=items,
            saved_resources=len(set().union(*(saves.get(m.topic_id, set()) for m in items))) if items else 0,
        ))
    matched = sum(1 for c in out if c.status != "unmatched")
    return SyllabusCoverage(
        goal_id=goal.id, syllabus=_summary(s, len(units)), has_roadmap=bool(topics), units=out,
        units_total=len(out), units_matched=matched, units_completed=sum(1 for c in out if c.status == "completed"),
        weak_units=sum(1 for c in out if c.weak), coverage_percent=round(100 * matched / len(out)) if out else 0,
        unplaced_topics=[UnplacedTopic(topic_id=t.id, title=t.title, status=t.status)
                         for t, _, _ in topics if t.id not in placed],
    )


@router.get("/goals/{goal_id}/syllabus", response_model=SyllabusCoverage)
async def goal_syllabus(goal_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                        db: AsyncSession = Depends(get_db)) -> SyllabusCoverage:
    """Syllabus coverage for the goal's active roadmap: each unit's matched topics, status and mastery, unmatched
    units, and roadmap topics outside the syllabus. 404 `SYLLABUS_NOT_SET` when no syllabus is linked."""
    return await coverage(db, user.id, await get_owned(db, Goal, goal_id, user.id, what="goal"))


@router.put("/goals/{goal_id}/syllabus", response_model=SyllabusCoverage)
async def set_goal_syllabus(goal_id: uuid.UUID, body: GoalSyllabusSet, user: CurrentUser = Depends(get_current_user),
                            db: AsyncSession = Depends(get_db)) -> SyllabusCoverage:
    """Link a syllabus to a goal. New roadmaps for the goal are generated against it."""
    goal = await get_owned(db, Goal, goal_id, user.id, what="goal", lock=True)
    s = await _visible(db, body.syllabus_id, user.id)
    goal.syllabus_id = s.id
    if not goal.exam_target and s.exam:
        goal.exam_target = s.exam[:200]
    await db.flush()
    return await coverage(db, user.id, goal)


@router.delete("/goals/{goal_id}/syllabus", status_code=status.HTTP_204_NO_CONTENT)
async def unlink_goal_syllabus(goal_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                               db: AsyncSession = Depends(get_db)) -> Response:
    goal = await get_owned(db, Goal, goal_id, user.id, what="goal", lock=True)
    goal.syllabus_id = None
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/goals/{goal_id}/syllabus/links", response_model=SyllabusCoverage)
async def link_topic(goal_id: uuid.UUID, body: SyllabusLink, user: CurrentUser = Depends(get_current_user),
                     db: AsyncSession = Depends(get_db)) -> SyllabusCoverage:
    """Correct the automatic matching: link a roadmap topic to a unit, or unlink it."""
    goal = await get_owned(db, Goal, goal_id, user.id, what="goal")
    if goal.syllabus_id is None:
        raise NotFoundError("This goal has no syllabus yet.", code="SYLLABUS_NOT_SET")
    unit = (await db.execute(select(SyllabusUnit).where(
        SyllabusUnit.id == body.unit_id, SyllabusUnit.syllabus_id == goal.syllabus_id))).scalar_one_or_none()
    if unit is None:
        raise NotFoundError("That unit isn't part of this goal's syllabus.")
    topic = await get_owned(db, RoadmapTopic, body.topic_id, user.id, what="topic")
    if topic.roadmap_id != goal.active_roadmap_id:
        raise NotFoundError("That topic isn't on this goal's current roadmap.")
    await db.execute(delete(SyllabusTopicOverride).where(
        SyllabusTopicOverride.user_id == user.id, SyllabusTopicOverride.unit_id == unit.id,
        SyllabusTopicOverride.topic_id == topic.id))
    await db.execute(pg_insert(SyllabusTopicOverride).values(
        user_id=user.id, unit_id=unit.id, topic_id=topic.id, method="manual" if body.linked else "rejected"))
    return await coverage(db, user.id, goal)


async def outline_for_prompt(db: AsyncSession, syllabus_id: uuid.UUID, user_id: uuid.UUID, budget: int = 6000
                             ) -> tuple[str, str] | None:
    """(title, outline text) for roadmap generation, or None if the syllabus is gone."""
    try:
        s = await _visible(db, syllabus_id, user_id)
    except NotFoundError:
        return None
    lines = []
    for u in await _units(db, s.id):
        line = f"- {u.code + ' ' if u.code else ''}{u.title}"
        if u.keywords:
            line += f": {', '.join(u.keywords)}"
        lines.append(line)
    return f"{s.title}{f' ({s.exam})' if s.exam else ''}", "\n".join(lines)[:budget]
