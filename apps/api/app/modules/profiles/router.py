from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import quotas
from app.core.config import get_settings
from app.core.database import service_session
from app.core.security import CurrentUser, _provisioned, get_current_user, get_db
from app.models import AuditLog, Document, Export, Profile
from app.modules.common import screen_text
from app.modules.history import store as history
from app.schemas.profile import LearnerContextSettings, ProfileOut, ProfileUpdate, UsageAllowance, UsageOut
from app.services.doc_files import stored_paths
from app.services.storage import get_storage

router = APIRouter(prefix="/users", tags=["profile"])


@router.get("/me", response_model=ProfileOut)
async def get_me(user: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> Profile:
    return (await db.execute(select(Profile).where(Profile.id == user.id))).scalar_one()


@router.get("/me/usage", response_model=UsageOut)
async def get_my_usage(user: CurrentUser = Depends(get_current_user)) -> UsageOut:
    """Today's AI and video-search allowances, so the app can show what's left before a limit is hit."""
    ai, tutor, video, resets_at = await quotas.usage_today(user.id)

    def out(u: quotas.Usage) -> UsageAllowance:
        return UsageAllowance(used=u.used, limit=u.limit or None,
                              remaining=max(0, u.limit - u.used) if u.limit else None)

    per_min = get_settings().rate_limit_ai_per_minute
    return UsageOut(ai_generations=out(ai), tutor_messages=out(tutor), video_searches=out(video),
                    ai_per_minute=per_min or None,
                    resets_at=resets_at)


async def _screen_learning_context(db: AsyncSession, user: CurrentUser, new: LearnerContextSettings) -> None:
    """Screen the preparation text that goes into AI prompts. Only changed values are checked, because the app sends
    the whole profile on every save and text stored before this check must not block an unrelated change."""
    prefs = (await db.execute(select(Profile.preferences).where(Profile.id == user.id))).scalar_one()
    old = (prefs or {}).get("learning_context") or {}

    def texts(d: dict) -> list[str]:
        return [d.get("exam_or_certification") or "", d.get("target_company") or "",
                d.get("role_or_apprenticeship") or "", d.get("learning_goals") or "",
                ", ".join(d.get("preferred_subjects") or [])]

    before = texts(old)
    changed = [t for t, b in zip(texts(new.model_dump()), before, strict=True) if t != b]
    await screen_text(user, "profile", *changed)


@router.patch("/me", response_model=ProfileOut)
async def update_me(body: ProfileUpdate, user: CurrentUser = Depends(get_current_user),
                    db: AsyncSession = Depends(get_db)) -> Profile:
    # Before the row lock: a detection is logged from another session, whose foreign key needs this profile row.
    if body.preferences is not None:
        await _screen_learning_context(db, user, body.preferences.learning_context)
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
    """Delete the learner's StudyPilot data: saved AI questions and stored files first (so an outage there stops
    the deletion with the account intact and retryable), then the profile, which cascades to every user-owned row.
    The Supabase Auth identity itself is removed through Supabase Auth."""
    settings = get_settings()
    # Locked first: an answer still being saved to the history finishes before it is cleared (see rag/router.py).
    profile = (await db.execute(select(Profile).where(Profile.id == user.id).with_for_update())).scalar_one()
    questions_deleted = await history.delete_all(user.id)  # its own database: nothing cascades to it
    doc_paths = [p for (path, meta) in (await db.execute(
        select(Document.storage_path, Document.metadata_)
        .where(Document.user_id == user.id, Document.storage_path.is_not(None))
    )).all() for p in stored_paths(path, meta)]
    export_paths = [p for (p,) in (await db.execute(
        select(Export.storage_path).where(Export.user_id == user.id, Export.storage_path.is_not(None))
    )).all()]
    storage = get_storage()
    if doc_paths:
        await storage.delete(settings.storage_bucket_documents, doc_paths)
    if export_paths:
        await storage.delete(settings.storage_bucket_exports, export_paths)
    await db.delete(profile)
    await db.flush()
    _provisioned.pop(user.id, None)
    async with service_session() as s:
        s.add(AuditLog(user_id=None, action_type="account_data_deleted",
                       ip_address=request.client.host if request.client else None,
                       payload={"subject": str(user.id), "files_deleted": len(doc_paths) + len(export_paths),
                                "questions_deleted": questions_deleted}))
    return {"status": "deleted", "files_deleted": len(doc_paths) + len(export_paths)}
