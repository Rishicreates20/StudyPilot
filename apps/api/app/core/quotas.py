"""Durable per-learner usage limits: AI generation per minute and per day, live video searches per day.

Vercel runs many short-lived instances that share no memory, so these counters live in Postgres
(`public.usage_counters`) rather than in-process. Each check is one atomic upsert. If the counter store is
unreachable the request is allowed (fail open) and the error is reported, so a database blip never blocks learning.
"""

from __future__ import annotations

import logging
import random
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import text

from app.core.config import get_settings
from app.core.database import service_session
from app.core.errors import DailyLimitReached, RateLimited
from app.core.observability import capture_exception

log = logging.getLogger("studypilot.quotas")
GLOBAL = "global"

_HIT = text(
    "insert into public.usage_counters (bucket, subject, window_start, count) values (:b, :s, :w, 1) "
    "on conflict (bucket, subject, window_start) do update set count = public.usage_counters.count + 1 "
    "returning count"
)
_PEEK = text("select count from public.usage_counters where bucket = :b and subject = :s and window_start = :w")
_PRUNE = text("delete from public.usage_counters where window_start < :cutoff")


def _tz() -> ZoneInfo:
    try:
        return ZoneInfo(get_settings().usage_day_timezone)
    except (ZoneInfoNotFoundError, ValueError):
        return ZoneInfo("UTC")


def day_window(now: datetime | None = None) -> tuple[datetime, datetime]:
    """(start, end) of the current day in the configured time zone, as UTC datetimes."""
    tz = _tz()
    local = (now or datetime.now(UTC)).astimezone(tz)
    start = datetime.combine(local.date(), time.min, tzinfo=tz)
    end = datetime.combine(local.date() + timedelta(days=1), time.min, tzinfo=tz)
    return start.astimezone(UTC), end.astimezone(UTC)


def minute_window(now: datetime | None = None) -> tuple[datetime, datetime]:
    now = now or datetime.now(UTC)
    start = now.replace(second=0, microsecond=0)
    return start, start + timedelta(minutes=1)


def _retry_after(end: datetime) -> str:
    return str(max(1, int((end - datetime.now(UTC)).total_seconds()) + 1))


def reset_label(end: datetime) -> str:
    """'midnight (IST)' style label for messages."""
    return f"midnight ({end.astimezone(_tz()).tzname()})"


async def hit(bucket: str, subject: str, window_start: datetime) -> int | None:
    """Count one use and return the new total, or None when the counter store failed (caller allows)."""
    try:
        async with service_session() as s:
            count = (await s.execute(_HIT, {"b": bucket, "s": subject, "w": window_start})).scalar_one()
            if random.random() < 0.01:  # noqa: S311 - opportunistic cleanup, not security
                await s.execute(_PRUNE, {"cutoff": datetime.now(UTC) - timedelta(days=3)})
        return int(count)
    except Exception as exc:  # noqa: BLE001 - fail open
        log.warning("usage counter %s failed, allowing: %s", bucket, exc)
        capture_exception(exc)
        return None


async def peek(bucket: str, subject: str, window_start: datetime) -> int:
    try:
        async with service_session() as s:
            return int((await s.execute(_PEEK, {"b": bucket, "s": subject, "w": window_start})).scalar() or 0)
    except Exception as exc:  # noqa: BLE001
        log.warning("usage counter read %s failed: %s", bucket, exc)
        return 0


# ---------------------------------------------------------------------------------------------------------
# AI generation
# ---------------------------------------------------------------------------------------------------------


async def check_ai(user_id: uuid.UUID) -> None:
    """Per-minute, per-day and app-wide AI limits. Raises RateLimited or DailyLimitReached."""
    settings = get_settings()
    await _check_minute("ai:minute", user_id, settings.rate_limit_ai_per_minute)
    await _check_day(
        "ai:day", user_id, settings.ai_daily_limit_per_user, "AI_DAILY_LIMIT",
        "You've used all {limit} AI generations for today. They reset at {reset}. "
        "You can still study lessons, quizzes and flashcards you already have.")
    await _check_global()


async def check_tutor(user_id: uuid.UUID) -> None:
    """The live tutor chat: counted apart from lessons and quizzes, but still part of the app-wide cap."""
    settings = get_settings()
    await _check_minute("tutor:minute", user_id, settings.rate_limit_tutor_per_minute)
    await _check_day(
        "tutor:day", user_id, settings.tutor_daily_limit_per_user, "TUTOR_DAILY_LIMIT",
        "You've sent all {limit} tutor messages for today. They reset at {reset}. "
        "Your lessons and this chat stay here to read.")
    await _check_global()


async def _check_minute(bucket: str, user_id: uuid.UUID, limit: int) -> None:
    if limit <= 0:
        return
    start, end = minute_window()
    count = await hit(bucket, str(user_id), start)
    if count is not None and count > limit:
        wait = _retry_after(end)
        raise RateLimited(
            f"You're going a little fast. Wait {wait} seconds, then try again.",
            headers={"Retry-After": wait},
            details=[{"field": "limit", "issue": f"{limit} per minute"}],
        )


async def _check_day(bucket: str, user_id: uuid.UUID, limit: int, code: str, message: str) -> None:
    if limit <= 0:
        return
    start, end = day_window()
    count = await hit(bucket, str(user_id), start)
    if count is not None and count > limit:
        raise DailyLimitReached(
            message.format(limit=limit, reset=reset_label(end)),
            code=code,
            headers={"Retry-After": _retry_after(end)},
            details=[{"field": "limit", "issue": str(limit)},
                     {"field": "resets_at", "issue": end.isoformat().replace("+00:00", "Z")}],
        )


async def _check_global() -> None:
    cap = get_settings().ai_daily_limit_global
    if cap <= 0:
        return
    start, end = day_window()
    count = await hit("ai:day", GLOBAL, start)
    if count is not None and count > cap:
        log.warning("app-wide AI daily cap reached (%s)", cap)
        raise DailyLimitReached(
            f"StudyPilot's AI is fully booked for today. It frees up at {reset_label(end)}. "
            "You can still study what you've already generated.",
            code="AI_CAPACITY_REACHED",
            headers={"Retry-After": _retry_after(end)},
            details=[{"field": "resets_at", "issue": end.isoformat().replace("+00:00", "Z")}],
        )


# ---------------------------------------------------------------------------------------------------------
# Live video search
# ---------------------------------------------------------------------------------------------------------


async def take_video_search(user_id: uuid.UUID | None) -> str | None:
    """Count one live YouTube search. Returns None when allowed, else the degraded reason to report:
    'daily_limit' (this learner) or 'quota_exhausted' (the app-wide budget)."""
    settings = get_settings()
    start, _ = day_window()
    per_user = settings.video_search_daily_limit_per_user
    if user_id is not None and per_user > 0:
        count = await hit("video:day", str(user_id), start)
        if count is not None and count > per_user:
            return "daily_limit"
    budget = settings.youtube_daily_search_budget
    if budget > 0:
        count = await hit("youtube:day", GLOBAL, start)
        if count is not None and count > budget:
            log.warning("youtube daily search budget reached; serving catalogue")
            return "quota_exhausted"
    return None


# ---------------------------------------------------------------------------------------------------------
# Web search in the AI tutor
# ---------------------------------------------------------------------------------------------------------


async def take_web_search(user_id: uuid.UUID) -> bool:
    """Count one question that searches the web. False when this learner or the app has none left today."""
    settings = get_settings()
    start, _ = day_window()
    for subject, limit in ((str(user_id), settings.web_search_daily_limit_per_user),
                           (GLOBAL, settings.web_search_daily_limit_global)):
        if limit > 0:
            count = await hit("web:day", subject, start)
            if count is not None and count > limit:
                return False
    return True


# ---------------------------------------------------------------------------------------------------------
# Usage summary for the UI
# ---------------------------------------------------------------------------------------------------------


@dataclass
class Usage:
    used: int
    limit: int  # 0 = unlimited


async def usage_today(user_id: uuid.UUID) -> tuple[Usage, Usage, Usage, datetime]:
    """(AI generations, tutor messages, video searches, when they reset)."""
    settings = get_settings()
    start, end = day_window()
    uid = str(user_id)
    ai = Usage(await peek("ai:day", uid, start), settings.ai_daily_limit_per_user)
    tutor = Usage(await peek("tutor:day", uid, start), settings.tutor_daily_limit_per_user)
    video = Usage(await peek("video:day", uid, start), settings.video_search_daily_limit_per_user)
    for u in (ai, tutor, video):
        if u.limit:
            u.used = min(u.used, u.limit)
    return ai, tutor, video, end
