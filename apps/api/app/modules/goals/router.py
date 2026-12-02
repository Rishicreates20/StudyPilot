from __future__ import annotations

import uuid
from typing import Literal

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import CurrentUser, get_current_user, get_db
from app.models import Goal, Roadmap
from app.modules.common import default_plan_days, get_owned, plan_days, screen_text
from app.schemas.common import Page, decode_cursor, encode_cursor
from app.schemas.goals import GoalCreate, GoalOut, GoalUpdate

router = APIRouter(prefix="/goals", tags=["goals"])


async def _to_out(db: AsyncSession, goals: list[Goal]) -> list[GoalOut]:
    ids = [g.active_roadmap_id for g in goals if g.active_roadmap_id]
    totals: dict[uuid.UUID, int] = {}
    if ids:
        totals = dict((await db.execute(select(Roadmap.id, Roadmap.total_minutes).where(Roadmap.id.in_(ids)))).all())
    out = []
    for g in goals:
        total = totals.get(g.active_roadmap_id) if g.active_roadmap_id else None
        days = plan_days(total, g.daily_minutes) if total else default_plan_days(g.daily_minutes)
        out.append(GoalOut.model_validate({**{c: getattr(g, c) for c in GoalOut.model_fields if c != "plan_days"},
                                           "plan_days": days}))
    return out


@router.post("", response_model=GoalOut, status_code=status.HTTP_201_CREATED)
async def create_goal(body: GoalCreate, user: CurrentUser = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)) -> GoalOut:
    await screen_text(user, "goal", body.title, body.description, body.target_outcome, body.exam_target)
    goal = Goal(user_id=user.id, **body.model_dump())
    db.add(goal)
    await db.flush()
    await db.refresh(goal)
    return (await _to_out(db, [goal]))[0]


@router.get("", response_model=Page[GoalOut])
async def list_goals(
    status_filter: Literal["active", "paused", "archived", "completed"] | None = Query(default=None, alias="status"),
    limit: int = Query(default=20, ge=1, le=100),
    cursor: str | None = None,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Page[GoalOut]:
    stmt = select(Goal).where(Goal.user_id == user.id)
    if status_filter:
        stmt = stmt.where(Goal.status == status_filter)
    if (c := decode_cursor(cursor)) is not None:
        ts, gid = c
        stmt = stmt.where(or_(Goal.updated_at < ts, and_(Goal.updated_at == ts, Goal.id < gid)))
    rows = (await db.execute(stmt.order_by(Goal.updated_at.desc(), Goal.id.desc()).limit(limit + 1))).scalars().all()
    items = list(rows[:limit])
    nxt = encode_cursor(items[-1].updated_at, items[-1].id) if len(rows) > limit else None
    return Page(items=await _to_out(db, items), next_cursor=nxt)


@router.get("/{goal_id}", response_model=GoalOut)
async def get_goal(goal_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                   db: AsyncSession = Depends(get_db)) -> GoalOut:
    return (await _to_out(db, [await get_owned(db, Goal, goal_id, user.id, what="goal")]))[0]


@router.patch("/{goal_id}", response_model=GoalOut)
async def update_goal(goal_id: uuid.UUID, body: GoalUpdate, user: CurrentUser = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)) -> GoalOut:
    goal = await get_owned(db, Goal, goal_id, user.id, lock=True, what="goal")
    data = body.model_dump(exclude_unset=True)
    await screen_text(user, "goal", data.get("title"), data.get("description"), data.get("target_outcome"))
    for k, v in data.items():
        setattr(goal, k, v)
    await db.flush()
    await db.refresh(goal)
    return (await _to_out(db, [goal]))[0]


@router.delete("/{goal_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_goal(goal_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)) -> Response:
    goal = await get_owned(db, Goal, goal_id, user.id, what="goal")
    await db.delete(goal)
    await db.flush()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
