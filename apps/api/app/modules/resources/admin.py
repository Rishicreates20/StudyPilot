"""Moderator and curator endpoints (RES-06, RES-09). Callers need `app_metadata.studypilot_role` of moderator or
admin in their Supabase JWT; everyone else gets 404. All writes to the shared catalogue run in a service session
and are audit-logged."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert

from app.core.database import service_session
from app.core.errors import NotFoundError
from app.core.security import CurrentUser, require_moderator
from app.models import AuditLog, LearningResource, ResourceFeedback, SourceRegistry
from app.modules.resources import service
from app.schemas.resources import (
    CuratedResourceIn,
    FeedbackQueueItem,
    ModerationDecision,
    ResourceCard,
    SourceOut,
    SourcePatch,
)

router = APIRouter(prefix="/admin", tags=["moderation"])

_STATUS_FOR = {"suppress": "suppressed", "block": "blocked", "restore": "available", "mark_unavailable": "unavailable"}


def _audit(request: Request, user: CurrentUser, action: str, payload: dict[str, object]) -> AuditLog:
    return AuditLog(user_id=user.id, action_type=action, payload=payload,
                    ip_address=request.client.host if request.client else None)


@router.get("/resource-feedback", response_model=list[FeedbackQueueItem])
async def feedback_queue(limit: int = Query(default=50, ge=1, le=200),
                         user: CurrentUser = Depends(require_moderator)) -> list[FeedbackQueueItem]:
    """Open reports grouped by resource, most-reported first. Reporter identities are not exposed."""
    async with service_session() as s:
        groups = (await s.execute(
            select(ResourceFeedback.resource_id, func.count(), func.count(func.distinct(ResourceFeedback.user_id)),
                   func.min(ResourceFeedback.created_at))
            .where(ResourceFeedback.status == "open", ResourceFeedback.feedback_type != "helpful")
            .group_by(ResourceFeedback.resource_id)
            .order_by(func.count(func.distinct(ResourceFeedback.user_id)).desc(), func.min(ResourceFeedback.created_at))
            .limit(limit))).all()
        out: list[FeedbackQueueItem] = []
        for rid, n, reporters, oldest in groups:
            r, src = (await s.execute(select(LearningResource, SourceRegistry)
                                      .join(SourceRegistry, SourceRegistry.id == LearningResource.source_id)
                                      .where(LearningResource.id == rid))).one()
            reports = (await s.execute(select(ResourceFeedback).where(
                ResourceFeedback.resource_id == rid, ResourceFeedback.status == "open",
                ResourceFeedback.feedback_type != "helpful"))).scalars().all()
            by_type: dict[str, int] = {}
            for f in reports:
                by_type[f.feedback_type] = by_type.get(f.feedback_type, 0) + 1
            out.append(FeedbackQueueItem(resource=service.to_card(r, src), open_reports=n, reporters=reporters,
                                         by_type=by_type, reasons=[f.reason for f in reports if f.reason][:20],
                                         oldest_report_at=oldest, report_ids=[f.id for f in reports]))
        return out


@router.post("/resources/{resource_id}/moderation", response_model=ResourceCard)
async def moderate(resource_id: uuid.UUID, body: ModerationDecision, request: Request,
                   user: CurrentUser = Depends(require_moderator)) -> ResourceCard:
    """Resolve every open report on a resource: dismiss them, or change the resource's status."""
    now = datetime.now(UTC)
    async with service_session() as s:
        row = (await s.execute(select(LearningResource, SourceRegistry)
                               .join(SourceRegistry, SourceRegistry.id == LearningResource.source_id)
                               .where(LearningResource.id == resource_id).with_for_update(of=LearningResource))).first()
        if row is None:
            raise NotFoundError("Resource not found.")
        r, src = row
        if body.decision != "dismiss":
            r.availability_status = _STATUS_FOR[body.decision]
            if body.decision in ("restore", "mark_unavailable"):
                r.last_checked_at = now
        await s.execute(update(ResourceFeedback).where(
            ResourceFeedback.resource_id == resource_id, ResourceFeedback.status == "open",
            ResourceFeedback.feedback_type != "helpful").values(
            status="dismissed" if body.decision in ("dismiss", "restore") else "actioned",
            reviewed_by=user.id, reviewed_at=now))
        s.add(_audit(request, user, "resource_moderated",
                     {"resource_id": str(resource_id), "decision": body.decision, "note": body.note}))
        await s.flush()
        return service.to_card(r, src)


@router.post("/resources", response_model=ResourceCard)
async def curate_resource(body: CuratedResourceIn, request: Request,
                          user: CurrentUser = Depends(require_moderator)) -> ResourceCard:
    """Add or update a curated catalogue entry (official course page, textbook chapter, practice set...).
    Unknown rights default to the source's policy, which is link-only unless reviewed."""
    async with service_session() as s:
        src = (await s.execute(select(SourceRegistry).where(SourceRegistry.provider_code == body.source_code))
               ).scalar_one_or_none()
        if src is None:
            raise NotFoundError("Source not found.")
        data = body.model_dump(exclude={"source_code", "syllabus_tags"})
        data["usage_policy"] = data["usage_policy"] or src.default_usage_policy
        data["licence"] = data["licence"] or src.default_licence
        if data["language"]:
            data["language"] = data["language"].lower()
        values = {**data, "source_id": src.id, "metadata_json": {"syllabus_tags": body.syllabus_tags,
                                                                 "curated_by": str(user.id)},
                  "availability_status": "available", "last_checked_at": datetime.now(UTC)}
        stmt = pg_insert(LearningResource).values(**values)
        stmt = stmt.on_conflict_do_update(
            index_elements=["source_id", "external_id"],
            set_={k: getattr(stmt.excluded, k) for k in values if k not in ("source_id", "external_id")},
        ).returning(LearningResource.id)
        rid = (await s.execute(stmt)).scalar_one()
        s.add(_audit(request, user, "resource_curated", {"resource_id": str(rid), "source": src.provider_code,
                                                         "external_id": body.external_id}))
        r = (await s.execute(select(LearningResource).where(LearningResource.id == rid)
                             .execution_options(populate_existing=True))).scalar_one()
        return service.to_card(r, src)


@router.patch("/sources/{provider_code}", response_model=SourceOut)
async def update_source(provider_code: str, body: SourcePatch, request: Request,
                        user: CurrentUser = Depends(require_moderator)) -> SourceOut:
    async with service_session() as s:
        src = (await s.execute(select(SourceRegistry).where(SourceRegistry.provider_code == provider_code)
                               .with_for_update())).scalar_one_or_none()
        if src is None:
            raise NotFoundError("Source not found.")
        changes = body.model_dump(exclude_unset=True)
        for k, v in changes.items():
            setattr(src, k, v)
        src.last_reviewed_at = datetime.now(UTC)
        s.add(_audit(request, user, "source_updated", {"source": provider_code, "changes": changes}))
        await s.flush()
        return SourceOut(code=src.provider_code, name=src.name, type=src.source_type, category=src.source_category,
                         trust_tier=src.trust_tier, integration_method=src.integration_method,
                         resource_types=src.resource_types, languages=src.languages,
                         official_domains=src.official_domains, terms_url=src.terms_url,
                         default_usage_policy=src.default_usage_policy, default_licence=src.default_licence,
                         policy_notes=src.policy_notes, last_reviewed_at=src.last_reviewed_at)
