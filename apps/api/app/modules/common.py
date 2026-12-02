"""Helpers shared by the domain modules: ownership-checked fetches, job enqueueing, idempotency, pacing."""

from __future__ import annotations

import hashlib
import json
import uuid
from typing import Any, TypeVar

from fastapi import Header
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai import guard
from app.core.config import get_settings
from app.core.database import service_session
from app.core.errors import ConflictError, NotFoundError, PromptInjectionDetected
from app.core.security import CurrentUser
from app.models import IdempotencyKey, Job, Notification
from app.models.base import Base

M = TypeVar("M", bound=Base)


async def get_owned(session: AsyncSession, model: type[M], id_: uuid.UUID, user_id: uuid.UUID,
                    *, lock: bool = False, what: str | None = None) -> M:
    """Fetch a row only if it belongs to the user. Missing and foreign rows both return 404 (no existence oracle)."""
    stmt = select(model).where(model.id == id_, model.user_id == user_id)  # type: ignore[attr-defined]
    if lock:
        stmt = stmt.with_for_update()
    obj = (await session.execute(stmt)).scalar_one_or_none()
    if obj is None:
        name = what or model.__name__
        raise NotFoundError(f"The requested {name} does not exist or access is denied.",
                            details=[{"field": f"{name.lower()}_id", "issue": "not found"}])
    return obj


def plan_days(total_minutes: int, daily_minutes: int) -> int:
    """Days to finish a plan at a daily pace (ceil). Used everywhere a 'Day N of M' is shown."""
    if total_minutes <= 0:
        return 0
    return max(1, -(-total_minutes // max(daily_minutes, 1)))


def default_plan_days(daily_minutes: int) -> int:
    """Pre-roadmap estimate, identical to the design system's MinutesPicker planDays()."""
    return max(10, min(60, round(900 / max(daily_minutes, 1))))


async def enqueue_job(session: AsyncSession, *, user_id: uuid.UUID, job_type: str, payload: dict[str, Any],
                      dedupe_key: str | None = None, max_attempts: int = 3) -> Job:
    """Insert a queued job. If an identical job (same dedupe key) is already queued/running, return it."""
    if dedupe_key:
        existing = (await session.execute(
            select(Job).where(Job.user_id == user_id, Job.dedupe_key == dedupe_key,
                              Job.status.in_(("queued", "running")))
        )).scalar_one_or_none()
        if existing:
            return existing
    job = Job(user_id=user_id, job_type=job_type, payload=payload, dedupe_key=dedupe_key,
              max_attempts=max_attempts, status="queued")
    session.add(job)
    await session.flush()
    await session.refresh(job)
    return job


def job_status_url(job_id: uuid.UUID) -> str:
    return f"{get_settings().api_prefix}/jobs/{job_id}"


async def notify(session: AsyncSession, user_id: uuid.UUID, kind: str, title: str, body: str | None = None,
                 data: dict[str, Any] | None = None) -> None:
    session.add(Notification(user_id=user_id, kind=kind, title=title, body=body, data=data or {}))


# ------------------------------------------------------------------------------------------- idempotency
IdempotencyHeader = Header(default=None, alias="Idempotency-Key", min_length=8, max_length=128,
                           description="Retry-safe key; repeating a request with the same key returns the "
                                       "original result instead of creating duplicate (billable) work.")


def _hash(body: Any) -> str:
    return hashlib.sha256(json.dumps(body, sort_keys=True, default=str).encode()).hexdigest()


async def idempotency_lookup(session: AsyncSession, user_id: uuid.UUID, endpoint: str, key: str | None,
                             body: Any) -> dict[str, Any] | None:
    """Returns the stored response for a replay. Uses the service connection because the table is internal."""
    if not key:
        return None
    from app.core.database import service_session

    h = _hash(body)
    async with service_session() as s:
        inserted = (await s.execute(
            pg_insert(IdempotencyKey).values(user_id=user_id, key=key, endpoint=endpoint, request_hash=h)
            .on_conflict_do_nothing().returning(IdempotencyKey.key)
        )).scalar_one_or_none()
        if inserted:
            return None
        row = (await s.execute(select(IdempotencyKey).where(
            IdempotencyKey.user_id == user_id, IdempotencyKey.endpoint == endpoint, IdempotencyKey.key == key
        ))).scalar_one()
    if row.request_hash != h:
        raise ConflictError("This Idempotency-Key was already used with a different request.",
                            code="IDEMPOTENCY_KEY_REUSED")
    if row.response is None:
        raise ConflictError("The original request with this Idempotency-Key is still in progress.",
                            code="IDEMPOTENCY_IN_PROGRESS", retryable=True)
    return row.response


async def idempotency_store(user_id: uuid.UUID, endpoint: str, key: str | None, status_code: int,
                            response: Any) -> None:
    if not key:
        return
    from sqlalchemy import update

    from app.core.database import service_session

    async with service_session() as s:
        await s.execute(update(IdempotencyKey).where(
            IdempotencyKey.user_id == user_id, IdempotencyKey.endpoint == endpoint, IdempotencyKey.key == key
        ).values(status_code=status_code, response=response))


async def idempotency_release(user_id: uuid.UUID, endpoint: str, key: str | None) -> None:
    """Forget a key whose request failed, so the client can retry with it."""
    if not key:
        return
    from sqlalchemy import delete

    from app.core.database import service_session

    async with service_session() as s:
        await s.execute(delete(IdempotencyKey).where(
            IdempotencyKey.user_id == user_id, IdempotencyKey.endpoint == endpoint, IdempotencyKey.key == key,
            IdempotencyKey.response.is_(None),
        ))


async def screen_text(user: CurrentUser, source: str, *texts: str | None) -> None:
    """Block learner text that tries to steer the model before it reaches any prompt."""
    for t in texts:
        match = guard.scan(t or "")
        if match:
            async with service_session() as s:
                await guard.record(s, user_id=user.id, source=source, source_id=None, match=match)
            if guard.is_blocking():
                raise PromptInjectionDetected(details=[{"field": source, "issue": match.pattern}])
