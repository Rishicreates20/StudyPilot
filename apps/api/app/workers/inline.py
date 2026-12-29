"""Serverless job execution (JOBS_INLINE=true), for hosts like Vercel that can't keep a worker running.

A queued job is claimed and run inside the request that polls for it, using the same claim/run/retry path as the
worker (task_runner.run_job), so backoff, dead-lettering and failure hooks behave the same. If the function is
frozen or killed mid-job, the lease expires after WORKER_VISIBILITY_TIMEOUT_SECONDS and the next poll recovers it.
The worker's periodic upkeep (stale-lease recovery, catalogue health check) runs at most every 10 minutes,
piggybacking on polls.

Polls stop when the learner closes the app, so a scheduler also calls sweep() to finish what they left behind.
"""

from __future__ import annotations

import logging
import time
import uuid

from sqlalchemy import text

from app.core.config import get_settings
from app.core.database import service_session
from app.core.observability import capture_exception
from app.core.redis import get_rate_limiter
from app.models import Job
from app.workers.task_runner import recover_stale, run_job, run_once

log = logging.getLogger("studypilot.worker.inline")
MAINTENANCE_EVERY_SECONDS = 600
SWEEP_START_SECONDS = 120  # start no new job after this, so the last one still fits in a 300 s function

_CLAIM = """
    update jobs set status = 'running', attempts = attempts + 1, locked_at = now(), locked_by = :worker,
                    updated_at = now()
    where id = (
        select id from jobs
        where status = 'queued' and run_after <= now() and user_id = :uid {extra}
        order by run_after
        for update skip locked
        limit 1
    )
    returning id
"""
CLAIM_ANY = text(_CLAIM.format(extra=""))
CLAIM_ONE = text(_CLAIM.format(extra="and id = :jid"))


async def _claim(user_id: uuid.UUID, job_id: uuid.UUID | None) -> Job | None:
    params = {"worker": f"inline:{uuid.uuid4().hex[:8]}", "uid": user_id}
    async with service_session() as s:
        if job_id is not None:
            jid = (await s.execute(CLAIM_ONE, {**params, "jid": job_id})).scalar_one_or_none()
        else:
            jid = (await s.execute(CLAIM_ANY, params)).scalar_one_or_none()
        return await s.get(Job, jid) if jid else None


async def maintenance() -> None:
    allowed, _ = await get_rate_limiter().hit("maint:inline", 1, MAINTENANCE_EVERY_SECONDS)
    if not allowed:
        return
    from app.modules.resources.service import refresh_catalogue

    try:
        await recover_stale()
        async with service_session() as s:
            await refresh_catalogue(s, batch=25)
    except Exception as exc:  # noqa: BLE001 - upkeep must never break the poll that carries it
        log.exception("inline maintenance failed")
        capture_exception(exc)


async def tick(user_id: uuid.UUID, job_id: uuid.UUID | None = None) -> str | None:
    """Run at most one due job for this user (the given one, or their oldest). No-op unless JOBS_INLINE.
    Returns the job's final status when one ran."""
    if not get_settings().jobs_inline:
        return None
    await maintenance()
    try:
        job = await _claim(user_id, job_id)
        if job is None:
            return None
        return await run_job(job)
    except Exception as exc:  # noqa: BLE001 - the poll still answers with the job's current state
        log.exception("inline job run failed")
        capture_exception(exc)
        return None


async def sweep() -> dict[str, int]:
    """Run every learner's due jobs, oldest first, until none are left or the time is up. No-op unless
    JOBS_INLINE. A job that fails goes back to the queue with its usual backoff, for the next poll or sweep."""
    if not get_settings().jobs_inline:
        return {"recovered": 0, "ran": 0}
    started, ran = time.monotonic(), 0
    recovered = await recover_stale()
    while time.monotonic() - started < SWEEP_START_SECONDS and await run_once("sweep") is not None:
        ran += 1
    return {"recovered": recovered, "ran": ran}
