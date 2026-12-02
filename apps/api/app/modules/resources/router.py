"""Learning sources, video lectures and resource recommendations (blueprint v1.1, section 05)."""

from __future__ import annotations

import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import and_, delete, func, select, tuple_
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import NotFoundError, ValidationFailed
from app.core.security import CurrentUser, get_current_user, get_db, rate_limit
from app.models import (
    LearningResource,
    ResourceFeedback,
    ResourceNote,
    RoadmapTopic,
    SourceRegistry,
    UserResourceSave,
    VideoProgress,
)
from app.modules.common import get_owned, screen_text
from app.modules.resources import ranking, service
from app.schemas.common import decode_cursor, encode_cursor
from app.schemas.resources import (
    AccessType,
    DurationFilter,
    FeedbackOut,
    FeedbackRequest,
    FilterSpec,
    LanguageFilter,
    Level,
    LibraryItem,
    LibraryPage,
    NoteCreate,
    NoteOut,
    NoteUpdate,
    ProgressEvent,
    ProgressResponse,
    RecommendationResponse,
    ResourceDetail,
    ResourceType,
    SaveOut,
    SaveRequest,
    SaveResponse,
    SourceCategory,
    SourceOut,
    SourcesResponse,
)

router = APIRouter(tags=["resources"])
search_rate_limit = rate_limit("resources", lambda s: 30)


def _filters(type_: list[str] | None, language: list[str] | None, level: list[str] | None, duration: str | None,
             source: list[str] | None, access: list[str] | None) -> ranking.Filters:
    return ranking.Filters(types=frozenset(type_ or ()), languages=frozenset(language or ()),
                           levels=frozenset(level or ()), duration=duration,
                           source_categories=frozenset(source or ()), access=frozenset(access or ()))


class _FilterParams:
    def __init__(
        self,
        type: list[ResourceType] | None = Query(default=None, description="video, course, textbook, article, practice"),
        language: list[LanguageFilter] | None = Query(default=None),
        level: list[Level] | None = Query(default=None),
        duration: DurationFilter | None = Query(default=None),
        source: list[SourceCategory] | None = Query(default=None, description="official, curated, community"),
        access: list[AccessType] | None = Query(default=None),
        limit: int = Query(default=6, ge=1, le=20),
    ) -> None:
        self.filters = _filters(type, language, level, duration, source, access)
        self.limit = limit


@router.get("/resources/recommendations", response_model=RecommendationResponse,
            dependencies=[Depends(search_rate_limit)])
async def recommendations(
    topic_id: uuid.UUID,
    params: _FilterParams = Depends(),
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> RecommendationResponse:
    """Ranked lectures, readings and practice for one roadmap topic, with match reasons and source metadata.
    Falls back to the cached catalogue when live providers are unavailable (`degraded`)."""
    topic = await get_owned(db, RoadmapTopic, topic_id, user.id, what="topic")
    ctx, goal = await service.topic_context(db, user.id, topic)
    query = f"{topic.title} {goal.title}"[:150]
    return await service.recommend(db, user_id=user.id, query=query, ctx=ctx, filters=params.filters, topic=topic,
                                   limit=params.limit)


@router.get("/resources/search", response_model=RecommendationResponse, dependencies=[Depends(search_rate_limit)])
async def search(
    q: str = Query(min_length=2, max_length=200),
    params: _FilterParams = Depends(),
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> RecommendationResponse:
    """Search the StudyPilot catalogue and permitted providers."""
    q = q.strip()
    await screen_text(user, "resources", q)
    ctx = await service.profile_context(db, user.id, q)
    return await service.recommend(db, user_id=user.id, query=q, ctx=ctx, filters=params.filters, topic=None,
                                   limit=params.limit)


@router.get("/sources", response_model=SourcesResponse)
async def sources(user: CurrentUser = Depends(get_current_user),
                  db: AsyncSession = Depends(get_db)) -> SourcesResponse:
    rows = (await db.execute(select(SourceRegistry).where(SourceRegistry.enabled.is_(True))
                             .order_by(SourceRegistry.trust_tier, SourceRegistry.name))).scalars().all()
    return SourcesResponse(
        sources=[SourceOut(code=s.provider_code, name=s.name, type=s.source_type, category=s.source_category,
                           trust_tier=s.trust_tier, integration_method=s.integration_method,
                           resource_types=s.resource_types, languages=s.languages, official_domains=s.official_domains,
                           terms_url=s.terms_url, default_usage_policy=s.default_usage_policy,
                           default_licence=s.default_licence, policy_notes=s.policy_notes,
                           last_reviewed_at=s.last_reviewed_at) for s in rows],
        filters=FilterSpec(types=["video", "course", "textbook", "article", "practice"],
                           languages=["en", "hi", "or", "other"], levels=list(ranking.LEVELS),
                           durations=list(ranking.DURATION_BUCKETS), source_categories=["official", "curated",
                                                                                        "community"],
                           access=["free", "paid", "sign_in", "unknown"]),
        live_providers={"youtube": bool(get_settings().youtube_api_key.get_secret_value())
                        and any(s.provider_code == "youtube" for s in rows)},
    )


@router.get("/resources/library", response_model=LibraryPage)
async def library(
    collection: str | None = Query(default=None, max_length=80),
    cursor: str | None = None,
    limit: int = Query(default=20, ge=1, le=100),
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> LibraryPage:
    """The learner's saved resources, newest first, across devices. Items a moderator has hidden drop out;
    items that went unavailable stay, with their availability_status."""
    stmt = (select(UserResourceSave, LearningResource, SourceRegistry, VideoProgress)
            .join(LearningResource, LearningResource.id == UserResourceSave.resource_id)
            .join(SourceRegistry, SourceRegistry.id == LearningResource.source_id)
            .outerjoin(VideoProgress, and_(VideoProgress.resource_id == UserResourceSave.resource_id,
                                           VideoProgress.user_id == user.id))
            .where(UserResourceSave.user_id == user.id))
    if collection:
        stmt = stmt.where(UserResourceSave.collection_name == collection)
    cur = decode_cursor(cursor)
    if cur:
        stmt = stmt.where(tuple_(UserResourceSave.saved_at, UserResourceSave.id) < tuple_(cur[0], cur[1]))
    rows = (await db.execute(stmt.order_by(UserResourceSave.saved_at.desc(), UserResourceSave.id.desc())
                             .limit(limit + 1))).all()
    collections = (await db.execute(select(UserResourceSave.collection_name).where(
        UserResourceSave.user_id == user.id).distinct().order_by(UserResourceSave.collection_name))).scalars().all()
    items = [LibraryItem(resource=service.to_card(r, s), collection_name=sv.collection_name, topic_id=sv.topic_id,
                         reminder_at=sv.reminder_at, saved_at=sv.saved_at, progress=service.progress_out(p))
             for sv, r, s, p in rows[:limit]]
    nxt = encode_cursor(rows[limit - 1][0].saved_at, rows[limit - 1][0].id) if len(rows) > limit else None
    return LibraryPage(items=items, next_cursor=nxt, collections=list(collections))


@router.get("/resources/{resource_id}", response_model=ResourceDetail)
async def get_resource(resource_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                       db: AsyncSession = Depends(get_db)) -> ResourceDetail:
    r, s = await service.get_resource(db, resource_id)
    saves = (await db.execute(select(UserResourceSave).where(
        UserResourceSave.user_id == user.id, UserResourceSave.resource_id == r.id))).scalars().all()
    prog = (await db.execute(select(VideoProgress).where(
        VideoProgress.user_id == user.id, VideoProgress.resource_id == r.id))).scalar_one_or_none()
    notes = (await db.execute(select(func.count()).where(
        ResourceNote.user_id == user.id, ResourceNote.resource_id == r.id))).scalar_one()
    return ResourceDetail(**service.card_fields(r, s), saves=[SaveOut.model_validate(x) for x in saves],
                          progress=service.progress_out(prog), note_count=notes, published_at=r.published_at)


@router.post("/resources/{resource_id}/save", response_model=SaveResponse)
async def save_resource(resource_id: uuid.UUID, body: SaveRequest, user: CurrentUser = Depends(get_current_user),
                        db: AsyncSession = Depends(get_db)) -> SaveResponse:
    """Save to (or, with `saved: false`, remove from) a collection in the learner's library."""
    if body.saved:
        r, _ = await service.get_resource(db, resource_id)
        if body.topic_id:
            await get_owned(db, RoadmapTopic, body.topic_id, user.id, what="topic")
        stmt = pg_insert(UserResourceSave).values(
            user_id=user.id, resource_id=r.id, collection_name=body.collection_name, topic_id=body.topic_id,
            reminder_at=body.reminder_at)
        await db.execute(stmt.on_conflict_do_update(
            index_elements=["user_id", "resource_id", "collection_name"],
            set_={"topic_id": stmt.excluded.topic_id, "reminder_at": stmt.excluded.reminder_at}))
        await service.mark_saved(db, user.id, r.id)
    else:
        await db.execute(delete(UserResourceSave).where(
            UserResourceSave.user_id == user.id, UserResourceSave.resource_id == resource_id,
            UserResourceSave.collection_name == body.collection_name))
    left = (await db.execute(select(UserResourceSave.collection_name).where(
        UserResourceSave.user_id == user.id, UserResourceSave.resource_id == resource_id))).scalars().all()
    return SaveResponse(resource_id=resource_id, saved=bool(left), collections=sorted(left))


@router.post("/resources/{resource_id}/progress", response_model=ProgressResponse)
async def record_progress(resource_id: uuid.UUID, body: ProgressEvent, user: CurrentUser = Depends(get_current_user),
                          db: AsyncSession = Depends(get_db)) -> ProgressResponse:
    """Player events from the official embed (or `open` for link-outs). The server works out watch time from
    positions and wall-clock time and decides completion itself; topic mastery is never changed here."""
    r, _ = await service.get_resource(db, resource_id)
    if body.topic_id:
        await get_owned(db, RoadmapTopic, body.topic_id, user.id, what="topic")
    prog, credited = await service.record_progress(db, user_id=user.id, resource=r, event=body.event,
                                                   position=body.position_seconds,
                                                   request_id=body.recommendation_request_id)
    acts = service.next_actions(body.topic_id, r.id) if body.event in ("ended", "pause") or prog.completed_at \
        else []
    return ProgressResponse(resource_id=r.id, progress=service.progress_out(prog), credited_seconds=credited,
                            next_actions=acts)


@router.post("/resources/{resource_id}/feedback", response_model=FeedbackOut, status_code=201)
async def report_resource(resource_id: uuid.UUID, body: FeedbackRequest, response: Response,
                          user: CurrentUser = Depends(get_current_user),
                          db: AsyncSession = Depends(get_db)) -> FeedbackOut:
    """Report a broken, irrelevant, low-quality or unsuitable resource (or mark it helpful). Reports go to the
    moderation queue; several independent reports hide the item until a moderator reviews it."""
    r, _ = await service.get_resource(db, resource_id)
    await screen_text(user, "resource_feedback", body.reason)
    existing = (await db.execute(select(ResourceFeedback).where(
        ResourceFeedback.user_id == user.id, ResourceFeedback.resource_id == r.id,
        ResourceFeedback.feedback_type == body.feedback_type, ResourceFeedback.status == "open"))).scalar_one_or_none()
    if existing is not None:
        response.status_code = 200
        return FeedbackOut.model_validate(existing)
    fb = ResourceFeedback(user_id=user.id, resource_id=r.id, feedback_type=body.feedback_type, reason=body.reason)
    db.add(fb)
    try:
        await db.flush()
    except IntegrityError:  # a concurrent duplicate tap
        raise ValidationFailed("You've already reported this.", code="DUPLICATE_REPORT") from None
    await db.refresh(fb)
    if body.feedback_type != "helpful":
        await service.apply_report_thresholds(db, r.id)
    return FeedbackOut.model_validate(fb)


# ------------------------------------------------------------------------------------------------ notes
def _note_out(n: ResourceNote, r: LearningResource) -> NoteOut:
    url = None
    if n.position_seconds is not None and r.resource_type == "video":
        sep = "&" if "?" in r.canonical_url else "?"
        url = f"{r.canonical_url}{sep}t={n.position_seconds}s"
    return NoteOut(id=n.id, resource_id=n.resource_id, topic_id=n.topic_id, position_seconds=n.position_seconds,
                   open_url=url or r.canonical_url, body=n.body, created_at=n.created_at, updated_at=n.updated_at)


@router.get("/resources/{resource_id}/notes", response_model=list[NoteOut])
async def list_notes(resource_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                     db: AsyncSession = Depends(get_db)) -> list[NoteOut]:
    r, _ = await service.get_resource(db, resource_id)
    notes = (await db.execute(select(ResourceNote).where(
        ResourceNote.user_id == user.id, ResourceNote.resource_id == r.id)
        .order_by(ResourceNote.position_seconds.asc().nulls_last(), ResourceNote.created_at))).scalars().all()
    return [_note_out(n, r) for n in notes]


@router.post("/resources/{resource_id}/notes", response_model=NoteOut, status_code=201)
async def create_note(resource_id: uuid.UUID, body: NoteCreate, user: CurrentUser = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)) -> NoteOut:
    """A learner-written note pinned to a playback timestamp (not copied transcript text)."""
    r, _ = await service.get_resource(db, resource_id)
    if body.topic_id:
        await get_owned(db, RoadmapTopic, body.topic_id, user.id, what="topic")
    if body.position_seconds is not None and r.duration_seconds is not None \
            and body.position_seconds > r.duration_seconds:
        raise ValidationFailed("That timestamp is past the end of the video.",
                               details=[{"field": "position_seconds", "issue": "out_of_range"}])
    n = ResourceNote(user_id=user.id, resource_id=r.id, topic_id=body.topic_id,
                     position_seconds=body.position_seconds, body=body.body)
    db.add(n)
    await db.flush()
    await db.refresh(n)
    return _note_out(n, r)


async def _owned_note(db: AsyncSession, note_id: uuid.UUID, user_id: uuid.UUID) -> tuple[ResourceNote,
                                                                                         LearningResource]:
    row = (await db.execute(select(ResourceNote, LearningResource)
                            .join(LearningResource, LearningResource.id == ResourceNote.resource_id)
                            .where(ResourceNote.id == note_id, ResourceNote.user_id == user_id))).first()
    if row is None:
        raise NotFoundError("Note not found.")
    return row[0], row[1]


@router.patch("/resource-notes/{note_id}", response_model=NoteOut)
async def update_note(note_id: uuid.UUID, body: NoteUpdate, user: CurrentUser = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)) -> NoteOut:
    n, r = await _owned_note(db, note_id, user.id)
    data = body.model_dump(exclude_unset=True)
    if "body" in data and data["body"] is None:
        raise ValidationFailed("A note can't be empty.", details=[{"field": "body", "issue": "required"}])
    for k, v in data.items():
        setattr(n, k, v)
    n.updated_at = datetime.now(n.created_at.tzinfo)
    await db.flush()
    return _note_out(n, r)


@router.delete("/resource-notes/{note_id}", status_code=204)
async def delete_note(note_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)) -> Response:
    n, _ = await _owned_note(db, note_id, user.id)
    await db.delete(n)
    return Response(status_code=204)
