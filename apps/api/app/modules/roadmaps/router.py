from __future__ import annotations

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, NotFoundError
from app.core.security import CurrentUser, ai_rate_limit, get_current_user, get_db
from app.models import Document, Goal, Roadmap, RoadmapModule, RoadmapTopic
from app.modules.common import enqueue_job, get_owned, job_status_url, screen_text
from app.modules.roadmaps.service import activate_roadmap, edit_roadmap, load_roadmap_out
from app.schemas.common import JobAccepted
from app.schemas.roadmaps import (
    RoadmapEdit,
    RoadmapGenerate,
    RoadmapOut,
    RoadmapVersionOut,
    TopicOut,
    TopicProgressUpdate,
)

router = APIRouter(tags=["roadmaps"])


@router.post("/roadmaps/generate", response_model=JobAccepted, status_code=status.HTTP_202_ACCEPTED,
             dependencies=[Depends(ai_rate_limit)])
async def generate_roadmap(body: RoadmapGenerate, user: CurrentUser = Depends(get_current_user),
                           db: AsyncSession = Depends(get_db)) -> JobAccepted:
    """Queues roadmap generation (model latency can exceed a request budget). Poll `status_url`; on success
    `result.roadmap_id` is a new draft version. Previous versions are never overwritten."""
    goal = await get_owned(db, Goal, body.goal_id, user.id, what="goal")
    if goal.status == "archived":
        raise ConflictError("Unarchive this goal before generating a roadmap.", code="GOAL_ARCHIVED")
    await screen_text(user, "roadmap_instructions", body.instructions)
    if body.document_ids:
        found = (await db.execute(select(Document.id).where(
            Document.id.in_(body.document_ids), Document.user_id == user.id))).scalars().all()
        if len(set(found)) != len(set(body.document_ids)):
            raise NotFoundError("One of the selected documents does not exist or access is denied.")
    job = await enqueue_job(
        db, user_id=user.id, job_type="roadmap_generate",
        payload={"goal_id": str(goal.id), "instructions": body.instructions,
                 "document_ids": [str(d) for d in body.document_ids]},
        dedupe_key=f"roadmap:{goal.id}",
    )
    return JobAccepted(job_id=job.id, status=job.status, status_url=job_status_url(job.id))


@router.get("/roadmaps/{roadmap_id}", response_model=RoadmapOut)
async def get_roadmap(roadmap_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)) -> RoadmapOut:
    return await load_roadmap_out(db, await get_owned(db, Roadmap, roadmap_id, user.id, what="roadmap"))


@router.get("/goals/{goal_id}/roadmap", response_model=RoadmapOut)
async def get_current_roadmap(goal_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                              db: AsyncSession = Depends(get_db)) -> RoadmapOut:
    """The active roadmap for a goal, or the newest draft if none is active yet."""
    goal = await get_owned(db, Goal, goal_id, user.id, what="goal")
    stmt = select(Roadmap).where(Roadmap.goal_id == goal.id, Roadmap.user_id == user.id)
    rm = (await db.execute(stmt.where(Roadmap.status == "active"))).scalar_one_or_none()
    if rm is None:
        rm = (await db.execute(stmt.order_by(Roadmap.version.desc()).limit(1))).scalar_one_or_none()
    if rm is None:
        raise NotFoundError("This goal has no roadmap yet. Generate one to get started.", code="ROADMAP_NOT_FOUND")
    return await load_roadmap_out(db, rm, goal.daily_minutes)


@router.get("/goals/{goal_id}/roadmaps", response_model=list[RoadmapVersionOut])
async def list_versions(goal_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                        db: AsyncSession = Depends(get_db)) -> list[Roadmap]:
    await get_owned(db, Goal, goal_id, user.id, what="goal")
    return list((await db.execute(select(Roadmap).where(Roadmap.goal_id == goal_id, Roadmap.user_id == user.id)
                                  .order_by(Roadmap.version.desc()))).scalars().all())


@router.patch("/roadmaps/{roadmap_id}", response_model=RoadmapOut, status_code=status.HTTP_201_CREATED)
async def edit(roadmap_id: uuid.UUID, body: RoadmapEdit, user: CurrentUser = Depends(get_current_user),
               db: AsyncSession = Depends(get_db)) -> RoadmapOut:
    """Customise a roadmap. Creates a new draft version (history is immutable); progress, mastery and lessons
    of topics kept by id are carried over. Activate the new version to start using it."""
    source = await get_owned(db, Roadmap, roadmap_id, user.id, what="roadmap")
    await screen_text(user, "roadmap_edit", body.title, body.summary,
                      *[t.title for m in body.modules for t in m.topics])
    new = await edit_roadmap(db, user.id, source, body)
    return await load_roadmap_out(db, new)


@router.post("/roadmaps/{roadmap_id}/activate", response_model=RoadmapOut)
async def activate(roadmap_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                   db: AsyncSession = Depends(get_db)) -> RoadmapOut:
    rm = await get_owned(db, Roadmap, roadmap_id, user.id, lock=True, what="roadmap")
    await activate_roadmap(db, rm)
    return await load_roadmap_out(db, rm)


@router.get("/topics/{topic_id}", response_model=TopicOut)
async def get_topic(topic_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                    db: AsyncSession = Depends(get_db)) -> TopicOut:
    from app.models import TopicMastery

    t = await get_owned(db, RoadmapTopic, topic_id, user.id, what="topic")
    m = (await db.execute(select(TopicMastery).where(TopicMastery.topic_id == t.id))).scalar_one_or_none()
    return TopicOut.model_validate({
        **{k: getattr(t, k) for k in TopicOut.model_fields if k not in ("mastery_score", "mastery_band")},
        "mastery_score": float(m.mastery_score) if m else None, "mastery_band": m.band if m else "not-assessed",
    })


@router.patch("/topics/{topic_id}/progress", response_model=TopicOut)
async def update_topic_progress(topic_id: uuid.UUID, body: TopicProgressUpdate,
                                user: CurrentUser = Depends(get_current_user),
                                db: AsyncSession = Depends(get_db)) -> TopicOut:
    """Mark a topic started or completed. Completion is learner-reported progress; it never changes mastery,
    which only moves with assessment evidence."""
    t = await get_owned(db, RoadmapTopic, topic_id, user.id, lock=True, what="topic")
    rm = (await db.execute(select(Roadmap).where(Roadmap.id == t.roadmap_id))).scalar_one()
    if rm.status != "active":
        raise ConflictError("Activate this roadmap version before tracking progress on it.",
                            code="ROADMAP_NOT_ACTIVE")
    now = datetime.now(UTC)
    if body.status == "active":
        if t.status == "upcoming":
            t.status = "active"
        t.started_at = t.started_at or now
    else:
        t.status = "completed"
        t.started_at = t.started_at or now
        t.completed_at = t.completed_at or now
        # Promote the next upcoming topic so the learner always has an "Up next".
        nxt = (await db.execute(
            select(RoadmapTopic).join(RoadmapModule, RoadmapModule.id == RoadmapTopic.module_id)
            .where(RoadmapTopic.roadmap_id == rm.id, RoadmapTopic.status == "upcoming", RoadmapTopic.id != t.id)
            .order_by(RoadmapModule.position, RoadmapTopic.position).limit(1)
        )).scalar_one_or_none()
        active_left = (await db.execute(select(RoadmapTopic.id).where(
            RoadmapTopic.roadmap_id == rm.id, RoadmapTopic.status == "active", RoadmapTopic.id != t.id
        ).limit(1))).scalar_one_or_none()
        if nxt and not active_left:
            nxt.status = "active"
            nxt.started_at = now
    await db.flush()
    return await get_topic(topic_id, user, db)
