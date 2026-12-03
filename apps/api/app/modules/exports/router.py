from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import CurrentUser, get_current_user, get_db, rate_limit
from app.models import Export, Goal, Roadmap, RoadmapTopic
from app.modules.common import enqueue_job, get_owned
from app.schemas.misc import ExportCreate, ExportOut
from app.services.storage import get_storage
from app.workers import inline

router = APIRouter(prefix="/exports", tags=["exports"])
export_rate_limit = rate_limit("exports", lambda s: 10)


async def _out(e: Export, with_url: bool) -> ExportOut:
    out = ExportOut.model_validate(e)
    if with_url and e.status == "completed" and e.storage_path:
        ttl = get_settings().signed_url_ttl_seconds
        out.download_url = await get_storage().signed_download_url(
            get_settings().storage_bucket_exports, e.storage_path, ttl, filename=e.filename)
        out.download_expires_in = ttl
    return out


@router.post("", response_model=ExportOut, status_code=status.HTTP_202_ACCEPTED,
             dependencies=[Depends(export_rate_limit)])
async def create_export(body: ExportCreate, user: CurrentUser = Depends(get_current_user),
                        db: AsyncSession = Depends(get_db)) -> ExportOut:
    """Start an export job. Content is rendered from persisted records, stored privately, and downloaded via
    a short-lived signed URL from GET /exports/{id} once `status` is `completed`."""
    if body.goal_id:
        await get_owned(db, Goal, body.goal_id, user.id, what="goal")
    if body.roadmap_id:
        await get_owned(db, Roadmap, body.roadmap_id, user.id, what="roadmap")
    if body.topic_id:
        await get_owned(db, RoadmapTopic, body.topic_id, user.id, what="topic")
    e = Export(user_id=user.id, export_type=body.export_type, format=body.format, status="queued",
               params=body.model_dump(mode="json", exclude={"export_type", "format"}))
    db.add(e)
    await db.flush()
    job = await enqueue_job(db, user_id=user.id, job_type="export_generate", payload={"export_id": str(e.id)})
    e.job_id = job.id
    await db.flush()
    await db.refresh(e)
    return await _out(e, with_url=False)


@router.get("", response_model=list[ExportOut])
async def list_exports(limit: int = Query(default=20, ge=1, le=100), user: CurrentUser = Depends(get_current_user),
                       db: AsyncSession = Depends(get_db)) -> list[ExportOut]:
    rows = (await db.execute(select(Export).where(Export.user_id == user.id)
                             .order_by(Export.created_at.desc()).limit(limit))).scalars().all()
    return [await _out(e, with_url=False) for e in rows]


@router.get("/{export_id}", response_model=ExportOut)
async def get_export(export_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                     db: AsyncSession = Depends(get_db)) -> ExportOut:
    e = await get_owned(db, Export, export_id, user.id, what="export")
    if e.job_id and e.status not in ("completed", "failed"):
        await inline.tick(user.id, e.job_id)  # serverless mode only
        await db.refresh(e)
    return await _out(e, with_url=True)
