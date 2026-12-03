from __future__ import annotations

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import quotas
from app.core.errors import ConflictError
from app.core.security import CurrentUser, get_current_user, get_db
from app.models import Job
from app.modules.common import get_owned
from app.schemas.misc import JobOut
from app.workers import inline

AI_JOB_TYPES = frozenset({"roadmap_generate"})  # retries spend the learner's AI allowance

router = APIRouter(prefix="/jobs", tags=["jobs"])


@router.get("/{job_id}", response_model=JobOut)
async def get_job(job_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                  db: AsyncSession = Depends(get_db)) -> Job:
    """Poll a background job. `error_code`/`error_message` are safe to show; `retryable` says whether
    POST /jobs/{id}/retry can help. In serverless mode (JOBS_INLINE) the poll also runs the job when it's due."""
    await inline.tick(user.id, job_id)
    return await get_owned(db, Job, job_id, user.id, what="job")


@router.get("", response_model=list[JobOut])
async def list_jobs(status_filter: str | None = Query(default=None, alias="status"),
                    limit: int = Query(default=20, ge=1, le=100), user: CurrentUser = Depends(get_current_user),
                    db: AsyncSession = Depends(get_db)) -> list[Job]:
    stmt = select(Job).where(Job.user_id == user.id)
    if status_filter:
        stmt = stmt.where(Job.status == status_filter)
    return list((await db.execute(stmt.order_by(Job.created_at.desc()).limit(limit))).scalars().all())


@router.post("/{job_id}/retry", response_model=JobOut, status_code=status.HTTP_202_ACCEPTED)
async def retry_job(job_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                    db: AsyncSession = Depends(get_db)) -> Job:
    job = await get_owned(db, Job, job_id, user.id, lock=True, what="job")
    if job.status not in ("failed", "dead") or not job.retryable:
        raise ConflictError("This job can't be retried.", code="JOB_NOT_RETRYABLE")
    if job.job_type in AI_JOB_TYPES:
        await quotas.check_ai(user.id)
    job.status, job.attempts, job.run_after = "queued", 0, datetime.now(UTC)
    job.error_code = job.error_message = None
    job.finished_at = None
    job.progress = 0
    await db.flush()
    await db.refresh(job)
    return job


@router.post("/{job_id}/cancel", response_model=JobOut)
async def cancel_job(job_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                     db: AsyncSession = Depends(get_db)) -> Job:
    job = await get_owned(db, Job, job_id, user.id, lock=True, what="job")
    if job.status != "queued":
        raise ConflictError("Only queued jobs can be cancelled.", code="JOB_NOT_CANCELLABLE")
    job.status, job.finished_at = "cancelled", datetime.now(UTC)
    await db.flush()
    await db.refresh(job)
    return job
