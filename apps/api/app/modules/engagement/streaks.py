"""Study streaks, counted in the learner's own time zone.

A day counts as studied when the learner logged a study session, reviewed a card, or submitted a quiz that day.
The current streak survives until the end of today: if today has no activity yet, it counts back from
yesterday, so a learner who studied every day this week still sees their streak in the morning.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

LOOKBACK_DAYS = 400

_ACTIVITY_DAYS = text("""
    select d from (
      select (started_at at time zone :tz)::date as d from study_sessions where user_id = :uid and started_at >= :since
      union
      select (reviewed_at at time zone :tz)::date from flashcard_reviews where user_id = :uid and reviewed_at >= :since
      union
      select (submitted_at at time zone :tz)::date from quiz_attempts
        where user_id = :uid and status = 'submitted' and submitted_at >= :since
    ) x order by d desc
""")


@dataclass(frozen=True, slots=True)
class StreakInfo:
    current: int
    best: int
    studied_today: bool
    active_days: frozenset[date]


def current_streak(days: set[date] | frozenset[date], today: date) -> int:
    cur = today if today in days else today - timedelta(days=1)
    n = 0
    while cur in days:
        n += 1
        cur -= timedelta(days=1)
    return n


def best_streak(days: set[date] | frozenset[date]) -> int:
    best = run = 0
    prev: date | None = None
    for d in sorted(days):
        run = run + 1 if prev is not None and d - prev == timedelta(days=1) else 1
        best = max(best, run)
        prev = d
    return best


async def activity_days(db: AsyncSession, user_id: uuid.UUID, tz: str, now: datetime | None = None) -> set[date]:
    now = now or datetime.now(UTC)
    rows = await db.execute(_ACTIVITY_DAYS, {"tz": tz, "uid": user_id, "since": now - timedelta(days=LOOKBACK_DAYS)})
    return set(rows.scalars().all())


async def streak_info(db: AsyncSession, user_id: uuid.UUID, tz: str, today: date,
                      now: datetime | None = None) -> StreakInfo:
    days = await activity_days(db, user_id, tz, now)
    cur = current_streak(days, today)
    return StreakInfo(current=cur, best=max(cur, best_streak(days)), studied_today=today in days,
                      active_days=frozenset(days))
