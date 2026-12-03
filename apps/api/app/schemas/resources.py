"""Blueprint v1.1 resource API contracts."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field

from app.schemas.common import Input, Output

ResourceType = Literal["video", "course", "textbook", "article", "practice"]
Level = Literal["beginner", "intermediate", "advanced"]
LanguageFilter = Literal["en", "hi", "or", "other"]
DurationFilter = Literal["under_10", "10_30", "30_60", "full_course"]
SourceCategory = Literal["official", "curated", "community"]
AccessType = Literal["free", "paid", "sign_in", "unknown"]
Playback = Literal["official_embed", "open_on_provider"]
FeedbackType = Literal["broken", "irrelevant", "low_quality", "unsuitable", "outdated", "misleading", "helpful"]


class SourceRef(Output):
    code: str
    name: str
    type: str
    category: SourceCategory
    trust_tier: int


class Usage(Output):
    policy: Literal["link_only", "embed_allowed", "reuse_permitted"]
    licence: str | None
    attribution: str | None
    terms_url: str | None
    note: str


class ResourceCard(Output):
    resource_id: uuid.UUID
    type: ResourceType
    title: str
    description: str | None
    creator_name: str | None
    source: SourceRef
    canonical_url: str
    embed_url: str | None
    playback: Playback
    thumbnail_url: str | None
    duration_seconds: int | None
    language: str | None
    captions_available: bool | None
    level: Level | None
    access_type: AccessType
    usage: Usage
    availability_status: str
    last_checked_at: datetime | None


class RankedResource(ResourceCard):
    rank: int
    score: float
    match_reason: str
    badges: list[str]
    score_components: dict[str, float]


class NextAction(Output):
    action: Literal["quiz", "lesson", "flashcards", "note", "practice"]
    label: str
    method: Literal["GET", "POST"]
    path: str
    body: dict[str, object] | None = None


class RecommendationResponse(Output):
    request_id: uuid.UUID
    topic_id: uuid.UUID | None
    generated_at: datetime
    results: list[RankedResource]
    next_actions: list[NextAction]
    degraded: bool = Field(description="True when live providers were skipped (quota, outage or not configured).")
    degraded_reason: str | None = Field(
        default=None, description="not_configured, provider_error, quota_exhausted (app-wide daily budget) or "
                                  "daily_limit (this learner used today's live video searches)")
    last_refreshed_at: datetime | None = Field(description="Newest provider check among the returned results.")


class SourceOut(Output):
    code: str
    name: str
    type: str
    category: SourceCategory
    trust_tier: int
    integration_method: str
    resource_types: list[str]
    languages: list[str]
    official_domains: list[str]
    terms_url: str | None
    default_usage_policy: str
    default_licence: str | None
    policy_notes: str | None
    last_reviewed_at: datetime | None


class FilterSpec(Output):
    types: list[str]
    languages: list[str]
    levels: list[str]
    durations: list[str]
    source_categories: list[str]
    access: list[str]


class SourcesResponse(Output):
    sources: list[SourceOut]
    filters: FilterSpec
    live_providers: dict[str, bool]


class ProgressOut(Output):
    position_seconds: int
    watched_seconds: int
    last_opened_at: datetime
    completed_at: datetime | None
    player_provider: str


class SaveOut(Output):
    collection_name: str
    topic_id: uuid.UUID | None
    reminder_at: datetime | None
    saved_at: datetime


class ResourceDetail(ResourceCard):
    saves: list[SaveOut]
    progress: ProgressOut | None
    note_count: int
    published_at: datetime | None


class SaveRequest(Input):
    saved: bool = True
    collection_name: str = Field(default="Saved", min_length=1, max_length=80)
    topic_id: uuid.UUID | None = None
    reminder_at: datetime | None = None


class SaveResponse(Output):
    resource_id: uuid.UUID
    saved: bool
    collections: list[str]


class LibraryItem(Output):
    resource: ResourceCard
    collection_name: str
    topic_id: uuid.UUID | None
    reminder_at: datetime | None
    saved_at: datetime
    progress: ProgressOut | None


class LibraryPage(Output):
    items: list[LibraryItem]
    next_cursor: str | None
    collections: list[str]


class ProgressEvent(Input):
    event: Literal["open", "heartbeat", "pause", "seek", "ended"]
    position_seconds: int = Field(default=0, ge=0, le=86_400)
    topic_id: uuid.UUID | None = None
    recommendation_request_id: uuid.UUID | None = None


class ProgressResponse(Output):
    resource_id: uuid.UUID
    progress: ProgressOut
    credited_seconds: int
    next_actions: list[NextAction]
    mastery_note: str = "Watching a lecture doesn't change topic mastery. Take a quick check to update it."


class FeedbackRequest(Input):
    feedback_type: FeedbackType
    reason: str | None = Field(default=None, max_length=1000)


class FeedbackOut(Output):
    id: uuid.UUID
    resource_id: uuid.UUID
    feedback_type: str
    reason: str | None
    status: str
    created_at: datetime


class NoteCreate(Input):
    body: str = Field(min_length=1, max_length=4000)
    position_seconds: int | None = Field(default=None, ge=0, le=86_400)
    topic_id: uuid.UUID | None = None


class NoteUpdate(Input):
    body: str | None = Field(default=None, min_length=1, max_length=4000)
    position_seconds: int | None = Field(default=None, ge=0, le=86_400)


class NoteOut(Output):
    id: uuid.UUID
    resource_id: uuid.UUID
    topic_id: uuid.UUID | None
    position_seconds: int | None
    open_url: str | None = Field(description="Canonical link that reopens the video at this timestamp.")
    body: str
    created_at: datetime
    updated_at: datetime


# ------------------------------------------------------------------------------------------------ moderation
class FeedbackQueueItem(Output):
    resource: ResourceCard
    open_reports: int
    reporters: int
    by_type: dict[str, int]
    reasons: list[str]
    oldest_report_at: datetime
    report_ids: list[uuid.UUID]


class ModerationDecision(Input):
    decision: Literal["dismiss", "suppress", "block", "restore", "mark_unavailable"]
    note: str | None = Field(default=None, max_length=1000)


class CuratedResourceIn(Input):
    source_code: str = Field(pattern=r"^[a-z0-9_]{2,40}$")
    external_id: str = Field(min_length=1, max_length=200)
    resource_type: ResourceType
    title: str = Field(min_length=1, max_length=500)
    description: str | None = Field(default=None, max_length=4000)
    canonical_url: str = Field(pattern=r"^https://", max_length=2000)
    embed_url: str | None = Field(default=None, pattern=r"^https://", max_length=2000)
    creator_name: str | None = Field(default=None, max_length=200)
    duration_seconds: int | None = Field(default=None, ge=0, le=10_000_000)
    language: str | None = Field(default=None, max_length=12)
    captions_available: bool | None = None
    level: Level | None = None
    access_type: AccessType = "unknown"
    licence: str | None = Field(default=None, max_length=200)
    attribution: str | None = Field(default=None, max_length=500)
    usage_policy: Literal["link_only", "embed_allowed", "reuse_permitted"] | None = None
    thumbnail_url: str | None = Field(default=None, pattern=r"^https://", max_length=2000)
    published_at: datetime | None = None
    syllabus_tags: list[str] = Field(default_factory=list, max_length=30)


class SourcePatch(Input):
    enabled: bool | None = None
    trust_tier: int | None = Field(default=None, ge=1, le=3)
    source_category: SourceCategory | None = None
    default_usage_policy: Literal["link_only", "embed_allowed", "reuse_permitted"] | None = None
    policy_notes: str | None = Field(default=None, max_length=2000)
