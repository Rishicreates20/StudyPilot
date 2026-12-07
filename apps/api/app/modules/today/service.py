"""Today's lessons: the learner's plan for one local day.

The plan starts with as many lessons as the learner usually takes on (their learned pace) and the learner can add
more with "+" or drop one. Every pick is stored, so the pace is learned from what the learner actually plans: the
average size of their plans over the last two weeks, between 1 and MAX_PACE.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import date, timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Goal, RoadmapModule, RoadmapTopic, TodayLesson

PACE_WINDOW_DAYS = 14
MAX_PACE = 5
MAX_PER_DAY = 10


@dataclass
class Pace:
    lessons_per_day: int
    days_observed: int


async def learned_pace(db: AsyncSession, user_id: uuid.UUID, today: date) -> Pace:
    """Average lessons planned per day over the last PACE_WINDOW_DAYS days that had a plan (today excluded)."""
    per_day = (await db.execute(
        select(TodayLesson.plan_date, func.count()).where(
            TodayLesson.user_id == user_id, TodayLesson.plan_date < today,
            TodayLesson.plan_date >= today - timedelta(days=PACE_WINDOW_DAYS))
        .group_by(TodayLesson.plan_date)
    )).all()
    if not per_day:
        return Pace(lessons_per_day=1, days_observed=0)
    avg = sum(n for _, n in per_day) / len(per_day)
    return Pace(lessons_per_day=max(1, min(MAX_PACE, int(avg + 0.5))), days_observed=len(per_day))


async def primary_goal(db: AsyncSession, user_id: uuid.UUID) -> Goal | None:
    """The goal Today is about: the most recently touched active goal that still has lessons to take."""
    goals = (await db.execute(select(Goal).where(Goal.user_id == user_id, Goal.status == "active",
                                                 Goal.active_roadmap_id.is_not(None))
                              .order_by(Goal.updated_at.desc()))).scalars().all()
    for g in goals:
        open_ = (await db.execute(select(func.count()).select_from(RoadmapTopic).where(
            RoadmapTopic.roadmap_id == g.active_roadmap_id,
            RoadmapTopic.status.in_(("active", "upcoming"))))).scalar_one()
        if open_:
            return g
    return None


async def candidates(db: AsyncSession, goal: Goal, exclude: set[uuid.UUID], limit: int) -> list[RoadmapTopic]:
    """The goal's next lessons in roadmap order: the one in progress first, then upcoming ones."""
    if not goal.active_roadmap_id or limit <= 0:
        return []
    stmt = (select(RoadmapTopic).join(RoadmapModule, RoadmapModule.id == RoadmapTopic.module_id)
            .where(RoadmapTopic.roadmap_id == goal.active_roadmap_id,
                   RoadmapTopic.status.in_(("active", "upcoming")))
            .order_by(RoadmapTopic.status != "active", RoadmapModule.position, RoadmapTopic.position))
    if exclude:
        stmt = stmt.where(RoadmapTopic.id.not_in(exclude))
    return list((await db.execute(stmt.limit(limit))).scalars().all())


async def rows_for(db: AsyncSession, user_id: uuid.UUID, day: date) -> list[TodayLesson]:
    return list((await db.execute(select(TodayLesson).where(
        TodayLesson.user_id == user_id, TodayLesson.plan_date == day).order_by(TodayLesson.position)
    )).scalars().all())


async def add(db: AsyncSession, user_id: uuid.UUID, day: date, goal: Goal, count: int, source: str) -> int:
    rows = await rows_for(db, user_id, day)
    room = MAX_PER_DAY - len(rows)
    picked = await candidates(db, goal, {r.topic_id for r in rows}, min(count, room))
    pos = (rows[-1].position + 1) if rows else 0
    for i, t in enumerate(picked):
        db.add(TodayLesson(user_id=user_id, plan_date=day, topic_id=t.id, goal_id=goal.id, position=pos + i,
                           source=source))
    await db.flush()
    return len(picked)


async def ensure_seeded(db: AsyncSession, user_id: uuid.UUID, day: date) -> None:
    """A day with no plan yet starts with the learner's usual number of lessons."""
    if await rows_for(db, user_id, day):
        return
    goal = await primary_goal(db, user_id)
    if goal is None:
        return
    pace = await learned_pace(db, user_id, day)
    await add(db, user_id, day, goal, pace.lessons_per_day, "auto")


async def remove(db: AsyncSession, user_id: uuid.UUID, day: date, topic_id: uuid.UUID) -> bool:
    res = await db.execute(delete(TodayLesson).where(
        TodayLesson.user_id == user_id, TodayLesson.plan_date == day, TodayLesson.topic_id == topic_id))
    await db.flush()
    return bool(res.rowcount)
