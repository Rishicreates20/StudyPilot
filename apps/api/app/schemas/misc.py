from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Any, Literal

from pydantic import Field, model_validator

from app.schemas.common import Input, LanguageCode, Output


# ------------------------------------------------------------------ RAG
class AskIn(Input):
    question: str = Field(min_length=2, max_length=2000)
    document_ids: list[uuid.UUID] = Field(default_factory=list, max_length=20,
                                          description="Limit to these documents; empty = all ready documents")
    topic_id: uuid.UUID | None = None
    language: LanguageCode | None = None
    top_k: int = Field(default=6, ge=1, le=12)


class CitationOut(Output):
    document_id: uuid.UUID
    document_title: str
    chunk_id: uuid.UUID
    page_number: int | None
    page_unit: Literal["page", "seconds", "none"]
    section: str | None
    snippet: str
    url: str | None = None


class AskOut(Output):
    answer: str
    grounded: bool
    citations: list[CitationOut]
    general_explanation: str | None
    coverage_note: str | None
    follow_up_questions: list[str]
    documents_searched: list[uuid.UUID]
    ai_generated: bool = True


# ------------------------------------------------------------------ mastery / recommendations
class TopicMasteryOut(Output):
    topic_id: uuid.UUID
    topic_title: str
    mastery_score: float
    band: str
    confidence: float
    questions_answered: int
    updated_at: datetime | None


class RecommendationOut(Output):
    id: uuid.UUID
    action: str
    reason: str
    topic_id: uuid.UUID | None
    goal_id: uuid.UUID | None
    evidence: dict[str, Any]
    status: str
    created_at: datetime


class RecommendationUpdate(Input):
    status: Literal["accepted", "dismissed", "done"]


# ------------------------------------------------------------------ analytics
class DayActivity(Output):
    date: date
    minutes: int
    active: bool


class MasteryDistribution(Output):
    mastered: int
    competent: int
    developing: int
    not_assessed: int


class UpNext(Output):
    goal_id: uuid.UUID
    goal_title: str
    topic_id: uuid.UUID
    topic_title: str
    module_title: str
    estimated_minutes: int
    day_number: int
    plan_days: int


class AnalyticsOverview(Output):
    has_data: bool
    active_goals: int
    study_minutes_today: int
    study_minutes_7d: int
    daily_goal_minutes: int
    streak_days: int
    week: list[DayActivity]
    lessons_completed: int
    topics_total: int
    quizzes_taken: int
    average_quiz_score: float | None
    cards_due: int
    cards_reviewed_7d: int
    mastery: MasteryDistribution
    up_next: UpNext | None
    generated_at: datetime


class GoalProgress(Output):
    goal_id: uuid.UUID
    roadmap_id: uuid.UUID | None
    topics_total: int
    topics_completed: int
    progress_percent: int
    minutes_planned: int
    minutes_studied: int
    average_mastery: float | None
    mastery: MasteryDistribution
    weakest_topics: list[TopicMasteryOut]


# ------------------------------------------------------------------ resources
class ResourceOut(Output):
    provider: str
    external_id: str
    title: str
    url: str
    channel_title: str | None
    language: str | None
    duration_seconds: int | None
    thumbnail_url: str | None
    published_at: str | None = None


class ResourceList(Output):
    items: list[ResourceOut]
    query: str
    language: str
    cached: bool


# ------------------------------------------------------------------ exports
ExportType = Literal["roadmap", "lesson_notes", "revision_sheet", "cheat_sheet", "flashcards", "data_export"]


class ExportCreate(Input):
    export_type: ExportType
    format: Literal["pdf", "markdown", "json", "csv"] = "pdf"
    goal_id: uuid.UUID | None = None
    roadmap_id: uuid.UUID | None = None
    topic_id: uuid.UUID | None = None

    @model_validator(mode="after")
    def _check(self) -> ExportCreate:
        needs = {"roadmap": ("roadmap_id", "goal_id"), "lesson_notes": ("topic_id", "roadmap_id", "goal_id"),
                 "revision_sheet": ("goal_id", "roadmap_id"), "cheat_sheet": ("goal_id", "roadmap_id")}
        if self.export_type in needs and not any(getattr(self, f) for f in needs[self.export_type]):
            raise ValueError(f"{self.export_type} needs one of {', '.join(needs[self.export_type])}")
        allowed = {"data_export": {"json"}, "flashcards": {"csv", "markdown", "pdf"}}
        fmts = allowed.get(self.export_type, {"pdf", "markdown"})
        if self.format not in fmts:
            raise ValueError(f"{self.export_type} supports formats: {', '.join(sorted(fmts))}")
        return self


class ExportOut(Output):
    id: uuid.UUID
    export_type: str
    format: str
    status: str
    filename: str | None
    size_bytes: int | None
    error_code: str | None
    job_id: uuid.UUID | None
    created_at: datetime
    completed_at: datetime | None
    download_url: str | None = None
    download_expires_in: int | None = None


# ------------------------------------------------------------------ jobs
class JobOut(Output):
    id: uuid.UUID
    job_type: str
    status: str
    stage: str | None
    progress: int
    result: dict[str, Any] | None
    error_code: str | None
    error_message: str | None
    retryable: bool
    attempts: int
    max_attempts: int
    created_at: datetime
    updated_at: datetime
    finished_at: datetime | None


# ------------------------------------------------------------------ notifications
class NotificationOut(Output):
    id: uuid.UUID
    kind: str
    title: str
    body: str | None
    data: dict[str, Any]
    read_at: datetime | None
    created_at: datetime


class NotificationUpdate(Input):
    read: bool
