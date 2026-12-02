from __future__ import annotations

import uuid
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import CurrentUser, get_current_user, get_db
from app.models import Goal, Recommendation, RoadmapModule, RoadmapTopic, TopicMastery
from app.modules.common import get_owned
from app.modules.mastery.service import plan_next_step
from app.schemas.misc import RecommendationOut, RecommendationUpdate, TopicMasteryOut

router = APIRouter(tags=["mastery"])


@router.get("/goals/{goal_id}/mastery", response_model=list[TopicMasteryOut])
async def goal_mastery(goal_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                       db: AsyncSession = Depends(get_db)) -> list[TopicMasteryOut]:
    """Per-topic mastery for the goal's active roadmap. Topics without assessment evidence are
    `not-assessed` with score 0."""
    goal = await get_owned(db, Goal, goal_id, user.id, what="goal")
    if not goal.active_roadmap_id:
        return []
    rows = (await db.execute(
        select(RoadmapTopic, TopicMastery)
        .join(RoadmapModule, RoadmapModule.id == RoadmapTopic.module_id)
        .outerjoin(TopicMastery, (TopicMastery.topic_id == RoadmapTopic.id) & (TopicMastery.user_id == user.id))
        .where(RoadmapTopic.roadmap_id == goal.active_roadmap_id)
        .order_by(RoadmapModule.position, RoadmapTopic.position)
    )).all()
    return [TopicMasteryOut(
        topic_id=t.id, topic_title=t.title, mastery_score=float(m.mastery_score) if m else 0.0,
        band=m.band if m else "not-assessed", confidence=float(m.confidence) if m else 0.0,
        questions_answered=m.questions_answered if m else 0, updated_at=m.updated_at if m else None,
    ) for t, m in rows]


@router.post("/goals/{goal_id}/next-step", response_model=RecommendationOut)
async def next_step(goal_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                    db: AsyncSession = Depends(get_db)) -> Recommendation:
    """Compute (and persist) the next learning action from saved evidence: revise a weak topic, clear due
    flashcards, take a quiz, continue, or start the next topic whose prerequisites are met."""
    await get_owned(db, Goal, goal_id, user.id, what="goal")
    return await plan_next_step(db, user.id, goal_id)


@router.get("/recommendations", response_model=list[RecommendationOut])
async def list_recommendations(
    goal_id: uuid.UUID | None = None,
    status_filter: Literal["pending", "accepted", "dismissed", "superseded", "done"] | None = Query(
        default="pending", alias="status"),
    limit: int = Query(default=20, ge=1, le=100),
    user: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db),
) -> list[Recommendation]:
    stmt = select(Recommendation).where(Recommendation.user_id == user.id)
    if goal_id:
        stmt = stmt.where(Recommendation.goal_id == goal_id)
    if status_filter:
        stmt = stmt.where(Recommendation.status == status_filter)
    return list((await db.execute(stmt.order_by(Recommendation.created_at.desc()).limit(limit))).scalars().all())


@router.patch("/recommendations/{rec_id}", response_model=RecommendationOut)
async def update_recommendation(rec_id: uuid.UUID, body: RecommendationUpdate,
                                user: CurrentUser = Depends(get_current_user),
                                db: AsyncSession = Depends(get_db)) -> Recommendation:
    rec = await get_owned(db, Recommendation, rec_id, user.id, lock=True, what="recommendation")
    rec.status = body.status
    await db.flush()
    await db.refresh(rec)
    return rec
