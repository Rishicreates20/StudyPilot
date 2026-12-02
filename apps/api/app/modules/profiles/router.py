from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import service_session
from app.core.security import CurrentUser, _provisioned, get_current_user, get_db
from app.models import AuditLog, Document, Export, Profile
from app.schemas.profile import ProfileOut, ProfileUpdate
from app.services.storage import get_storage

router = APIRouter(prefix="/users", tags=["profile"])


@router.get("/me", response_model=ProfileOut)
async def get_me(user: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> Profile:
    return (await db.execute(select(Profile).where(Profile.id == user.id))).scalar_one()


@router.patch("/me", response_model=ProfileOut)
async def update_me(body: ProfileUpdate, user: CurrentUser = Depends(get_current_user),
                    db: AsyncSession = Depends(get_db)) -> Profile:
    profile = (await db.execute(select(Profile).where(Profile.id == user.id).with_for_update())).scalar_one()
    data = body.model_dump(exclude_unset=True)
    if "preferences" in data and body.preferences is not None:
        profile.preferences = body.preferences.model_dump(mode="json")
        data.pop("preferences")
    if data.pop("onboarding_completed", None):
        profile.onboarding_completed_at = profile.onboarding_completed_at or datetime.now(UTC)
    for k, v in data.items():
        setattr(profile, k, v)
    await db.flush()
    await db.refresh(profile)
    return profile


@router.delete("/me", status_code=status.HTTP_200_OK)
async def delete_me(request: Request, user: CurrentUser = Depends(get_current_user),
                    db: AsyncSession = Depends(get_db)) -> dict:
    """Delete the learner's StudyPilot data: stored files first (so a storage outage leaves everything intact and
    retryable), then the profile, which cascades to every user-owned row. The Supabase Auth identity itself is
    removed through Supabase Auth."""
    settings = get_settings()
    doc_paths = [p for (p,) in (await db.execute(
        select(Document.storage_path).where(Document.user_id == user.id, Document.storage_path.is_not(None))
    )).all()]
    export_paths = [p for (p,) in (await db.execute(
        select(Export.storage_path).where(Export.user_id == user.id, Export.storage_path.is_not(None))
    )).all()]
    storage = get_storage()
    if doc_paths:
        await storage.delete(settings.storage_bucket_documents, doc_paths)
    if export_paths:
        await storage.delete(settings.storage_bucket_exports, export_paths)
    profile = (await db.execute(select(Profile).where(Profile.id == user.id))).scalar_one()
    await db.delete(profile)
    await db.flush()
    _provisioned.pop(user.id, None)
    async with service_session() as s:
        s.add(AuditLog(user_id=None, action_type="account_data_deleted",
                       ip_address=request.client.host if request.client else None,
                       payload={"subject": str(user.id), "files_deleted": len(doc_paths) + len(export_paths)}))
    return {"status": "deleted", "files_deleted": len(doc_paths) + len(export_paths)}
