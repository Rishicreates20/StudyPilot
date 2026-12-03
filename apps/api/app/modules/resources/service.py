"""Resource recommendations, search, playback progress and catalogue refresh (blueprint v1.1)."""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import and_, func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import elevated
from app.core.errors import NotFoundError, ValidationFailed
from app.models import (
    Goal,
    LearningResource,
    Profile,
    ResourceFeedback,
    ResourceRecommendationEvent,
    ResourceTopicMap,
    Roadmap,
    RoadmapModule,
    RoadmapTopic,
    SourceRegistry,
    VideoProgress,
)
from app.modules.resources import providers, ranking
from app.schemas.resources import (
    NextAction,
    ProgressOut,
    RankedResource,
    RecommendationResponse,
    ResourceCard,
    SourceRef,
    Usage,
)

log = logging.getLogger("studypilot.resources")

USAGE_NOTES = {
    "link_only": "Link only. Open it on the provider's site; StudyPilot doesn't copy or rehost it.",
    "embed_allowed": "Plays in the provider's official player with its controls and branding intact.",
    "reuse_permitted": "The licence permits reuse with attribution.",
}
UNKNOWN_RIGHTS_NOTE = "Link only. Reuse not verified."
COMPLETION_RATIO = 0.9
PLAYBACK_RATE_MAX = 2.0
CLOCK_SLACK_SECONDS = 5


# ------------------------------------------------------------------------------------------------ cards
def playback_mode(r: LearningResource) -> str:
    if r.embed_url and r.usage_policy in ("embed_allowed", "reuse_permitted") \
            and (r.metadata_json or {}).get("embeddable", True) is not False:
        return "official_embed"
    return "open_on_provider"


def usage_for(r: LearningResource, s: SourceRegistry) -> Usage:
    note = USAGE_NOTES[r.usage_policy]
    if r.usage_policy == "link_only" and not (r.licence or s.default_licence):
        note = UNKNOWN_RIGHTS_NOTE
    return Usage(policy=r.usage_policy, licence=r.licence or s.default_licence,
                 attribution=r.attribution or r.creator_name or s.name, terms_url=s.terms_url, note=note)


def card_fields(r: LearningResource, s: SourceRegistry) -> dict[str, Any]:
    return {
        "resource_id": r.id, "type": r.resource_type, "title": r.title, "description": r.description,
        "creator_name": r.creator_name,
        "source": SourceRef(code=s.provider_code, name=s.name, type=s.source_type, category=s.source_category,
                            trust_tier=s.trust_tier),
        "canonical_url": r.canonical_url, "embed_url": r.embed_url if playback_mode(r) == "official_embed" else None,
        "playback": playback_mode(r), "thumbnail_url": r.thumbnail_url, "duration_seconds": r.duration_seconds,
        "language": r.language, "captions_available": r.captions_available, "level": r.level,
        "access_type": r.access_type, "usage": usage_for(r, s), "availability_status": r.availability_status,
        "last_checked_at": r.last_checked_at,
    }


def to_card(r: LearningResource, s: SourceRegistry) -> ResourceCard:
    return ResourceCard(**card_fields(r, s))


async def get_resource(db: AsyncSession, resource_id: uuid.UUID) -> tuple[LearningResource, SourceRegistry]:
    """Visible catalogue entry (RLS hides suppressed, blocked and disabled-source rows) or 404."""
    row = (await db.execute(
        select(LearningResource, SourceRegistry).join(SourceRegistry, SourceRegistry.id == LearningResource.source_id)
        .where(LearningResource.id == resource_id, SourceRegistry.enabled.is_(True),
               LearningResource.availability_status.not_in(("suppressed", "blocked")))
    )).first()
    if row is None:
        raise NotFoundError("Resource not found.")
    return row[0], row[1]


def next_actions(topic_id: uuid.UUID | None, resource_id: uuid.UUID | None = None) -> list[NextAction]:
    """Active-study steps offered after a resource (RES-10). Quizzes come from the topic lesson, never from a
    video transcript."""
    acts: list[NextAction] = []
    if topic_id:
        acts += [
            NextAction(action="quiz", label="Take a 5-question topic check", method="POST",
                       path="/api/v1/assessments/generate",
                       body={"topic_id": str(topic_id), "question_count": 5, "difficulty": "mixed"}),
            NextAction(action="lesson", label="Read the StudyPilot recap for this topic", method="GET",
                       path=f"/api/v1/topics/{topic_id}/lesson"),
            NextAction(action="flashcards", label="Make revision flashcards", method="POST",
                       path="/api/v1/flashcards/generate", body={"topic_id": str(topic_id), "count": 8}),
        ]
    if resource_id:
        acts.append(NextAction(action="note", label="Add a note at this moment", method="POST",
                               path=f"/api/v1/resources/{resource_id}/notes"))
    return acts


# ------------------------------------------------------------------------------------------------ context
async def topic_context(db: AsyncSession, user_id: uuid.UUID, topic: RoadmapTopic) -> tuple[ranking.Context, Goal]:
    module_title, goal = (await db.execute(
        select(RoadmapModule.title, Goal)
        .join(Roadmap, Roadmap.id == RoadmapModule.roadmap_id)
        .join(Goal, and_(Goal.id == Roadmap.goal_id, Goal.user_id == user_id))
        .where(RoadmapModule.id == topic.module_id, RoadmapModule.user_id == user_id)
    )).one()
    level = goal.current_level if goal.current_level in ranking.LEVELS else None
    ctx = ranking.Context(
        topic_title=topic.title,
        topic_text=" ".join(x for x in (topic.title, topic.objective, module_title) if x),
        level=level, language=goal.preferred_language,
        minutes_available=topic.estimated_minutes or goal.daily_minutes,
    )
    return ctx, goal


async def profile_context(db: AsyncSession, user_id: uuid.UUID, q: str) -> ranking.Context:
    p = (await db.execute(select(Profile).where(Profile.id == user_id))).scalar_one_or_none()
    if p is None:
        return ranking.Context(topic_title=q, topic_text=q)
    return ranking.Context(topic_title=q, topic_text=q, level=p.learning_level, language=p.preferred_language,
                           minutes_available=p.daily_minutes)


# ------------------------------------------------------------------------------------------------ candidates
async def _load_candidates(db: AsyncSession, ids: list[uuid.UUID], *, provider_rank: dict[uuid.UUID, int],
                           mapped: dict[uuid.UUID, ResourceTopicMap]) -> list[tuple[ranking.Candidate,
                                                                                    LearningResource,
                                                                                    SourceRegistry]]:
    if not ids:
        return []
    rows = (await db.execute(
        select(LearningResource, SourceRegistry).join(SourceRegistry, SourceRegistry.id == LearningResource.source_id)
        .where(LearningResource.id.in_(ids), SourceRegistry.enabled.is_(True))
    )).all()
    # Report counts span all learners, so read them outside the learner's RLS view (aggregates only).
    async with elevated(db):
        counts = (await db.execute(
            select(ResourceFeedback.resource_id, ResourceFeedback.feedback_type,
                   func.count(func.distinct(ResourceFeedback.user_id)))
            .where(ResourceFeedback.resource_id.in_(ids), ResourceFeedback.status == "open")
            .group_by(ResourceFeedback.resource_id, ResourceFeedback.feedback_type)
        )).all()
    neg: dict[uuid.UUID, int] = {}
    pos: dict[uuid.UUID, int] = {}
    for rid, ftype, n in counts:
        if ftype == "helpful":
            pos[rid] = pos.get(rid, 0) + n
        elif ftype in ranking.NEGATIVE_FEEDBACK:
            neg[rid] = neg.get(rid, 0) + n
    names = dict((await db.execute(select(SourceRegistry.provider_code, SourceRegistry.name))).all())
    out = []
    for r, s in rows:
        verified_code = (r.metadata_json or {}).get("verified_source") if r.creator_verified else None
        m = mapped.get(r.id)
        out.append((ranking.Candidate(
            id=r.id, resource_type=r.resource_type, title=r.title, description=r.description,
            creator_name=r.creator_name, creator_key=r.creator_external_id, duration_seconds=r.duration_seconds,
            language=r.language, captions_available=r.captions_available, level=r.level, access_type=r.access_type,
            availability_status=r.availability_status, last_checked_at=r.last_checked_at,
            published_at=r.published_at, source_code=s.provider_code, source_name=s.name,
            source_category=s.source_category, trust_tier=s.trust_tier,
            verified_official=names.get(verified_code) if verified_code else None,
            provider_rank=provider_rank.get(r.id),
            map_relevance=float(m.relevance_score) if m is not None and m.reviewed_at else None,
            syllabus_reference=m.syllabus_reference if m is not None else None,
            negative_reports=neg.get(r.id, 0), helpful_reports=pos.get(r.id, 0),
        ), r, s))
    return out


def _wants_video(filters: ranking.Filters) -> bool:
    return (not filters.types or "video" in filters.types) and \
        (not filters.source_categories or "community" in filters.source_categories)


Gathered = tuple[list[tuple[ranking.Candidate, LearningResource, SourceRegistry]], str | None]


async def gather(db: AsyncSession, *, query: str, ctx: ranking.Context, filters: ranking.Filters,
                 topic: RoadmapTopic | None, user_id: uuid.UUID | None = None) -> Gathered:
    """Collect candidates from the curated catalogue, previous topic mappings and a live YouTube search.
    Returns (candidates, degraded_reason)."""
    provider_rank: dict[uuid.UUID, int] = {}
    degraded: str | None = None
    if _wants_video(filters):
        yt = await providers.source_by_code(db, "youtube")
        if yt is not None and yt.enabled:
            lang = ctx.language if ctx.language in ranking.LANGUAGE_NAMES else None
            if filters.languages and len(filters.languages) == 1:
                only = next(iter(filters.languages))
                lang = only if only in ranking.LANGUAGE_NAMES else lang
            try:
                hits = await providers.youtube_search(query, lang, user_id=user_id)
                ids = await providers.upsert_catalogue(db, yt.id, [h.row for h in hits])
                provider_rank = {ids[h.row["external_id"]]: h.rank for h in hits if h.row["external_id"] in ids}
            except providers.ProviderUnavailable as exc:
                degraded = exc.reason
    ids = list(provider_rank)
    ids += [rid for rid, _ in await providers.catalogue_search(db, ctx.topic_text or query) if rid not in provider_rank]
    mapped: dict[uuid.UUID, ResourceTopicMap] = {}
    if topic is not None:
        for m in (await db.execute(select(ResourceTopicMap).where(ResourceTopicMap.topic_id == topic.id))).scalars():
            mapped[m.resource_id] = m
            if m.resource_id not in ids:
                ids.append(m.resource_id)
    return await _load_candidates(db, ids, provider_rank=provider_rank, mapped=mapped), degraded


async def recommend(db: AsyncSession, *, user_id: uuid.UUID, query: str, ctx: ranking.Context,
                    filters: ranking.Filters, topic: RoadmapTopic | None, limit: int) -> RecommendationResponse:
    cands, degraded = await gather(db, query=query, ctx=ctx, filters=filters, topic=topic, user_id=user_id)
    by_id = {c.id: (r, s) for c, r, s in cands}
    picked = ranking.rank([c for c, _, _ in cands], ctx, filters, limit)
    request_id = uuid.uuid4()
    results: list[RankedResource] = []
    for pos, sc in enumerate(picked, start=1):
        r, s = by_id[sc.candidate.id]
        results.append(RankedResource(**card_fields(r, s), rank=pos, score=sc.score, match_reason=sc.match_reason,
                                      badges=sc.badges, score_components=sc.components))
    if picked:
        db.add_all([ResourceRecommendationEvent(
            user_id=user_id, topic_id=topic.id if topic else None, resource_id=sc.candidate.id,
            request_id=request_id, rank_position=pos, score=sc.score, score_components=sc.components,
        ) for pos, sc in enumerate(picked, start=1)])
        if topic is not None:
            stmt = pg_insert(ResourceTopicMap).values([{
                "user_id": user_id, "topic_id": topic.id, "resource_id": sc.candidate.id,
                "match_reason": sc.match_reason, "relevance_score": min(1.0, sc.components["relevance"]),
            } for sc in picked])
            await db.execute(stmt.on_conflict_do_update(
                index_elements=["topic_id", "resource_id"],
                set_={"match_reason": stmt.excluded.match_reason, "relevance_score": stmt.excluded.relevance_score},
                where=ResourceTopicMap.reviewed_at.is_(None)))
        await db.flush()
    checked = [r.last_checked_at for r in results if r.last_checked_at]
    return RecommendationResponse(
        request_id=request_id, topic_id=topic.id if topic else None, generated_at=datetime.now(UTC),
        results=results, next_actions=next_actions(topic.id if topic else None),
        degraded=degraded is not None, degraded_reason=degraded,
        last_refreshed_at=max(checked) if checked else None,
    )


# ------------------------------------------------------------------------------------------------ progress
def credit_watch_time(prev_position: int, prev_event_at: datetime, new_position: int, now: datetime) -> int:
    """Seconds of viewing to credit between two player events. The client only reports positions; credit is
    bounded by wall-clock time (at most 2x playback) so seeking or replaying events can't inflate it."""
    advanced = new_position - prev_position
    if advanced <= 0:
        return 0
    elapsed = max(0.0, (now - prev_event_at).total_seconds())
    return int(min(advanced, elapsed * PLAYBACK_RATE_MAX + CLOCK_SLACK_SECONDS))


async def record_progress(db: AsyncSession, *, user_id: uuid.UUID, resource: LearningResource, event: str,
                          position: int, request_id: uuid.UUID | None) -> tuple[VideoProgress, int]:
    if resource.duration_seconds is not None and position > resource.duration_seconds + CLOCK_SLACK_SECONDS:
        raise ValidationFailed("That position is past the end of the video.",
                               details=[{"field": "position_seconds", "issue": "out_of_range"}])
    embedded = playback_mode(resource) == "official_embed"
    if not embedded and event != "open":
        raise ValidationFailed("Playback progress is only tracked for videos played in the official player.",
                               details=[{"field": "event", "issue": "not_trackable"}])
    now = datetime.now(UTC)
    prog = (await db.execute(select(VideoProgress).where(
        VideoProgress.user_id == user_id, VideoProgress.resource_id == resource.id).with_for_update()
    )).scalar_one_or_none()
    if prog is None:
        prog = VideoProgress(user_id=user_id, resource_id=resource.id, position_seconds=0, watched_seconds=0,
                             last_opened_at=now, last_event_at=now,
                             player_provider="youtube_iframe" if embedded else "external")
        db.add(prog)
    credited = 0
    if event == "open":
        prog.last_opened_at = now
        if embedded:
            prog.position_seconds = position or prog.position_seconds
    else:
        if event in ("heartbeat", "pause", "ended"):
            credited = credit_watch_time(prog.position_seconds, prog.last_event_at, position, now)
        cap = resource.duration_seconds if resource.duration_seconds is not None else 86_400
        prog.watched_seconds = min(cap, prog.watched_seconds + credited)
        prog.position_seconds = position
    prog.last_event_at = now
    if prog.completed_at is None and resource.duration_seconds and \
            prog.watched_seconds >= COMPLETION_RATIO * resource.duration_seconds:
        prog.completed_at = now  # a viewing milestone only; topic mastery is never touched here
    if event == "open":
        await _mark_event(db, user_id, resource.id, request_id, clicked=True)
    await db.flush()
    return prog, credited


async def _mark_event(db: AsyncSession, user_id: uuid.UUID, resource_id: uuid.UUID, request_id: uuid.UUID | None,
                      *, clicked: bool = False, saved: bool = False) -> None:
    latest = select(ResourceRecommendationEvent.id).where(
        ResourceRecommendationEvent.user_id == user_id, ResourceRecommendationEvent.resource_id == resource_id,
        ResourceRecommendationEvent.shown_at > datetime.now(UTC) - timedelta(days=1))
    if request_id:
        latest = latest.where(ResourceRecommendationEvent.request_id == request_id)
    latest = latest.order_by(ResourceRecommendationEvent.shown_at.desc()).limit(1).scalar_subquery()
    values: dict[str, Any] = {}
    if clicked:
        values["clicked_at"] = func.coalesce(ResourceRecommendationEvent.clicked_at, func.now())
    if saved:
        values["saved_at"] = func.coalesce(ResourceRecommendationEvent.saved_at, func.now())
    await db.execute(update(ResourceRecommendationEvent).where(ResourceRecommendationEvent.id == latest)
                     .values(**values))


def progress_out(p: VideoProgress | None) -> ProgressOut | None:
    return ProgressOut.model_validate(p) if p is not None else None


async def mark_saved(db: AsyncSession, user_id: uuid.UUID, resource_id: uuid.UUID) -> None:
    await _mark_event(db, user_id, resource_id, None, saved=True)


# ------------------------------------------------------------------------------------------------ feedback
async def apply_report_thresholds(db: AsyncSession, resource_id: uuid.UUID) -> None:
    """Hide an item pending review once enough different learners report a problem; queue broken links for a
    recheck. Runs elevated because it reads every learner's reports and writes the shared catalogue."""
    settings = get_settings()
    async with elevated(db):
        reporters = (await db.execute(
            select(func.count(func.distinct(ResourceFeedback.user_id))).where(
                ResourceFeedback.resource_id == resource_id, ResourceFeedback.status == "open",
                ResourceFeedback.feedback_type.in_(ranking.NEGATIVE_FEEDBACK - {"irrelevant"}))
        )).scalar_one()
        broken = (await db.execute(
            select(func.count()).where(ResourceFeedback.resource_id == resource_id,
                                       ResourceFeedback.status == "open", ResourceFeedback.feedback_type == "broken")
        )).scalar_one()
        if reporters >= settings.resource_report_suppress_threshold:
            await db.execute(update(LearningResource).where(
                LearningResource.id == resource_id,
                LearningResource.availability_status.not_in(("blocked",))).values(availability_status="suppressed"))
        elif broken:
            await db.execute(update(LearningResource).where(LearningResource.id == resource_id)
                             .values(last_checked_at=None))


# ------------------------------------------------------------------------------------------------ refresh
async def refresh_catalogue(db: AsyncSession, *, batch: int = 50) -> dict[str, int]:
    """Background health check (blueprint: 'Background refresh'): re-read stale YouTube records with videos.list
    (1 quota unit per 50 ids) and mark removed/private videos unavailable. Moderation states are left alone.
    Runs in a service session."""
    settings = get_settings()
    yt = await providers.source_by_code(db, "youtube")
    if yt is None or not settings.youtube_api_key.get_secret_value():
        return {"checked": 0, "unavailable": 0}
    cutoff = datetime.now(UTC) - timedelta(days=settings.resource_recheck_days)
    stale = (await db.execute(
        select(LearningResource.id, LearningResource.external_id).where(
            LearningResource.source_id == yt.id,
            LearningResource.availability_status.in_(("available", "unknown", "unavailable")),
            (LearningResource.last_checked_at.is_(None)) | (LearningResource.last_checked_at < cutoff))
        .order_by(LearningResource.last_checked_at.asc().nulls_first()).limit(batch)
    )).all()
    if not stale:
        return {"checked": 0, "unavailable": 0}
    try:
        items = await providers.youtube_videos([ext for _, ext in stale])
    except providers.ProviderUnavailable as exc:
        log.warning("catalogue refresh skipped: %s", exc.reason)
        return {"checked": 0, "unavailable": 0}
    rows = [providers.normalise_video(i, settings.youtube_verified_channels) for i in items]
    await providers.upsert_catalogue(db, yt.id, rows)
    found = {r["external_id"] for r in rows}
    gone = [rid for rid, ext in stale if ext not in found]
    if gone:
        await db.execute(update(LearningResource).where(
            LearningResource.id.in_(gone), LearningResource.availability_status.not_in(("suppressed", "blocked")))
            .values(availability_status="unavailable", last_checked_at=datetime.now(UTC)))
    return {"checked": len(stale), "unavailable": len(gone) + sum(r["availability_status"] != "available"
                                                                  for r in rows)}
