"""Today's lesson plan: GET it (seeded from the learner's pace), add the next N lessons with +, or drop one."""

from __future__ import annotations

import uuid
from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, NotFoundError
from app.core.security import CurrentUser, get_current_user, get_db
from app.models import Goal, Profile, RoadmapModule, RoadmapTopic
from app.modules.common import get_owned
from app.modules.today import service
from app.schemas.today import TodayAdd, TodayLessonOut, TodayPlan

router = APIRouter(prefix="/today", tags=["today"])


async def local_today(db: AsyncSession, user_id: uuid.UUID) -> date:
    tz = (await db.execute(select(Profile.timezone).where(Profile.id == user_id))).scalar_one()
    return datetime.now(UTC).astimezone(ZoneInfo(tz)).date()


async def build_plan(db: AsyncSession, user_id: uuid.UUID, day: date) -> TodayPlan:
    rows = await service.rows_for(db, user_id, day)
    details: dict[uuid.UUID, tuple[RoadmapTopic, str, Goal]] = {}
    if rows:
        found = (await db.execute(
            select(RoadmapTopic, RoadmapModule.title, Goal)
            .join(RoadmapModule, RoadmapModule.id == RoadmapTopic.module_id)
            .join(Goal, Goal.active_roadmap_id == RoadmapTopic.roadmap_id)
            .where(RoadmapTopic.id.in_([r.topic_id for r in rows]), Goal.user_id == user_id)
        )).all()
        details = {t.id: (t, mt, g) for t, mt, g in found}
    items = []
    for r in rows:
        if r.topic_id not in details:
            continue
        t, module_title, g = details[r.topic_id]
        items.append(TodayLessonOut(topic_id=t.id, topic_title=t.title, module_title=module_title, goal_id=g.id,
                                    goal_title=g.title, estimated_minutes=t.estimated_minutes,
                                    status=t.status, source=r.source))
    goal = None
    if items and items[-1].status != "completed":
        goal = await db.get(Goal, items[-1].goal_id)
    goal = goal or await service.primary_goal(db, user_id)
    can_add = 0
    if goal is not None and len(rows) < service.MAX_PER_DAY:
        can_add = len(await service.candidates(db, goal, {r.topic_id for r in rows},
                                               service.MAX_PER_DAY - len(rows)))
    pace = await service.learned_pace(db, user_id, day)
    return TodayPlan(date=day, items=items, completed=sum(1 for i in items if i.status == "completed"),
                     total_minutes=sum(i.estimated_minutes for i in items), can_add=can_add,
                     lessons_per_day=pace.lessons_per_day, pace_days_observed=pace.days_observed)


@router.get("", response_model=TodayPlan)
async def get_today(user: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> TodayPlan:
    """Today's lessons. The first visit of a day fills the plan with the learner's usual number of lessons."""
    day = await local_today(db, user.id)
    await service.ensure_seeded(db, user.id, day)
    return await build_plan(db, user.id, day)


@router.post("/lessons", response_model=TodayPlan)
async def add_lessons(body: TodayAdd, user: CurrentUser = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)) -> TodayPlan:
    """Add the next `count` lessons of a goal's roadmap to today. Each pick also teaches the API the learner's pace."""
    day = await local_today(db, user.id)
    await service.ensure_seeded(db, user.id, day)
    if body.goal_id:
        goal = await get_owned(db, Goal, body.goal_id, user.id, what="goal")
    else:
        goal = await service.primary_goal(db, user.id)
    if goal is None or not goal.active_roadmap_id:
        raise ConflictError("Start a roadmap first, then add its lessons to today.", code="NO_ACTIVE_ROADMAP")
    added = await service.add(db, user.id, day, goal, body.count, "added")
    if not added:
        raise ConflictError("There are no more lessons to add today.", code="NOTHING_TO_ADD")
    return await build_plan(db, user.id, day)


@router.delete("/lessons/{topic_id}", response_model=TodayPlan)
async def remove_lesson(topic_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                        db: AsyncSession = Depends(get_db)) -> TodayPlan:
    """Take a lesson off today's plan (it stays on the roadmap). A finished lesson stays as today's work."""
    day = await local_today(db, user.id)
    t = await get_owned(db, RoadmapTopic, topic_id, user.id, what="topic")
    if t.status == "completed":
        raise ConflictError("You've already finished this lesson today.", code="LESSON_DONE")
    if not await service.remove(db, user.id, day, topic_id):
        raise NotFoundError("That lesson isn't on today's plan.")
    return await build_plan(db, user.id, day)
