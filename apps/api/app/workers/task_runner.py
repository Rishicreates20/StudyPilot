"""PostgreSQL-backed job queue worker (SELECT ... FOR UPDATE SKIP LOCKED). No Redis required.

Run with:  python -m app.workers.task_runner

* claims one job at a time per slot (WORKER_CONCURRENCY slots), marks it running with a lease
* retries retryable failures with exponential backoff + jitter, up to max_attempts, then marks it `dead`
* terminal failures (unsupported file, invalid content) fail immediately with a safe error code
* recovers jobs whose worker died (lease older than WORKER_VISIBILITY_TIMEOUT_SECONDS)
"""

from __future__ import annotations

import asyncio
import logging
import os
import random
import signal
import socket
import time
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import text, update

from app.core.config import get_settings
from app.core.context import new_request_id, set_request_id
from app.core.database import dispose_engine, service_session
from app.core.observability import capture_exception, init_sentry
from app.models import Job
from app.modules.resources.service import refresh_catalogue
from app.workers.tasks import HANDLERS, JobFailure

log = logging.getLogger("studypilot.worker")

CLAIM_SQL = text("""
    update jobs set status = 'running', attempts = attempts + 1, locked_at = now(), locked_by = :worker,
                    updated_at = now()
    where id = (
        select id from jobs
        where status = 'queued' and run_after <= now()
        order by run_after
        for update skip locked
        limit 1
    )
    returning id
""")

RECOVER_SQL = text("""
    update jobs set
        status = case when attempts >= max_attempts then 'dead' else 'queued' end,
        error_code = case when attempts >= max_attempts then :code else error_code end,
        error_message = case when attempts >= max_attempts then :message else error_message end,
        retryable = true, locked_at = null, locked_by = null, run_after = now(),
        finished_at = case when attempts >= max_attempts then now() else finished_at end
    where status = 'running' and locked_at < now() - make_interval(secs => :timeout)
    returning id, status
""")
TIMED_OUT = JobFailure("WORKER_TIMEOUT", "This took too long and was stopped. Try again.", retryable=True)


def backoff_seconds(attempt: int) -> float:
    base = min(600.0, 10.0 * 2 ** (attempt - 1))
    return base + random.uniform(0, base / 2)  # noqa: S311 - jitter


async def claim(worker_id: str) -> Job | None:
    async with service_session() as s:
        jid = (await s.execute(CLAIM_SQL, {"worker": worker_id})).scalar_one_or_none()
        if jid is None:
            return None
        return await s.get(Job, jid)


async def recover_stale() -> int:
    async with service_session() as s:
        rows = (await s.execute(RECOVER_SQL, {
            "timeout": get_settings().worker_visibility_timeout_seconds,
            "code": TIMED_OUT.code, "message": TIMED_OUT.message})).all()
        dead = [await s.get(Job, r.id) for r in rows if r.status == "dead"]
    if rows:
        log.warning("recovered %d stale jobs", len(rows))
    for job in dead:  # out of tries: tell the learner, or their source looks like it's still being read
        if job is not None:
            await _failed(job, TIMED_OUT, final=True)
    return len(rows)


async def _failed(job: Job, failure: JobFailure, *, final: bool) -> None:
    """Let the job's own records (the source, the export) show the failure."""
    _, on_failure = HANDLERS.get(job.job_type, (None, None))
    if on_failure is None:
        return
    try:
        await on_failure(job, failure, final)
    except Exception:  # noqa: BLE001
        log.exception("failure hook for job %s failed", job.id)


async def run_job(job: Job) -> str:
    """Execute one claimed job and record its outcome. Returns the final status."""
    set_request_id(f"job_{job.id.hex[:12]}")
    handler, _ = HANDLERS.get(job.job_type, (None, None))
    now = datetime.now(UTC)
    if handler is None:
        failure = JobFailure("UNKNOWN_JOB_TYPE", "This job type isn't supported.", retryable=False)
    else:
        try:
            result = await handler(job)
        except JobFailure as exc:
            failure = exc
        except Exception as exc:  # noqa: BLE001 - unexpected bug: retry, then dead-letter
            log.exception("job %s (%s) crashed", job.id, job.job_type)
            capture_exception(exc)
            failure = JobFailure("INTERNAL_ERROR", "Something went wrong while processing. We'll retry.",
                                 retryable=True)
            _ = exc
        else:
            async with service_session() as s:
                await s.execute(update(Job).where(Job.id == job.id).values(
                    status="completed", progress=100, stage="done", result=result, error_code=None,
                    error_message=None, retryable=False, locked_at=None, locked_by=None, finished_at=now))
            log.info("job %s (%s) completed", job.id, job.job_type)
            return "completed"

    will_retry = failure.retryable and job.attempts < job.max_attempts
    final_status = "queued" if will_retry else ("dead" if failure.retryable else "failed")
    async with service_session() as s:
        await s.execute(update(Job).where(Job.id == job.id).values(
            status=final_status, error_code=failure.code, error_message=failure.message,
            retryable=failure.retryable, locked_at=None, locked_by=None,
            run_after=now + timedelta(seconds=backoff_seconds(job.attempts)) if will_retry else now,
            finished_at=None if will_retry else now))
    await _failed(job, failure, final=not will_retry)
    log.warning("job %s (%s) %s: %s", job.id, job.job_type, final_status, failure.code)
    return final_status


async def run_once(worker_id: str = "inline") -> str | None:
    """Claim and run a single job (used by tests and `--once`)."""
    job = await claim(worker_id)
    if job is None:
        return None
    return await run_job(job)


async def _slot(worker_id: str, stop: asyncio.Event) -> None:
    settings = get_settings()
    while not stop.is_set():
        try:
            job = await claim(worker_id)
        except Exception:  # noqa: BLE001 - database blip: back off and keep going
            log.exception("claim failed")
            await asyncio.sleep(5)
            continue
        if job is None:
            try:
                await asyncio.wait_for(stop.wait(), timeout=settings.worker_poll_interval_seconds)
            except TimeoutError:
                pass
            continue
        set_request_id(new_request_id())
        await run_job(job)


async def main() -> None:
    settings = get_settings()
    logging.basicConfig(level=settings.log_level, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    init_sentry()
    worker_id = f"{socket.gethostname()}:{os.getpid()}:{uuid.uuid4().hex[:6]}"
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop.set)
        except NotImplementedError:
            pass

    async def janitor() -> None:
        last_refresh = 0.0
        while not stop.is_set():
            try:
                await recover_stale()
            except Exception:  # noqa: BLE001
                log.exception("stale-job recovery failed")
            if time.monotonic() - last_refresh > 3600:  # hourly catalogue health check (v1.1 background refresh)
                last_refresh = time.monotonic()
                try:
                    async with service_session() as s:
                        stats = await refresh_catalogue(s)
                    if stats["checked"]:
                        log.info("catalogue refresh: %s", stats)
                except Exception:  # noqa: BLE001
                    log.exception("catalogue refresh failed")
            try:
                await asyncio.wait_for(stop.wait(), timeout=60)
            except TimeoutError:
                pass

    log.info("worker %s starting with %d slots", worker_id, settings.worker_concurrency)
    await asyncio.gather(janitor(), *[_slot(f"{worker_id}/{i}", stop) for i in range(settings.worker_concurrency)])
    await dispose_engine()


if __name__ == "__main__":
    asyncio.run(main())
