from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import Field

from app.schemas.common import Input, LanguageCode, Output

LessonMode = Literal["simpler", "standard", "deep_dive"]


class LessonGenerate(Input):
    topic_id: uuid.UUID
    mode: LessonMode = "standard"
    language: LanguageCode | None = None
    document_ids: list[uuid.UUID] = Field(default_factory=list, max_length=10)
    regenerate: bool = Field(default=False, description="Create a new version even if one exists")


class LessonOut(Output):
    id: uuid.UUID
    topic_id: uuid.UUID
    version: int
    mode: str
    language: str
    content: dict[str, Any]
    source_document_ids: list[uuid.UUID]
    ai_generated: bool = True
    generation: dict[str, Any]
    created_at: datetime


class LessonVersionOut(Output):
    id: uuid.UUID
    version: int
    mode: str
    language: str
    created_at: datetime


class StudySessionCreate(Input):
    activity_type: Literal["lesson", "quiz", "flashcards", "reading", "tutor", "other"]
    topic_id: uuid.UUID | None = None
    goal_id: uuid.UUID | None = None
    started_at: datetime
    ended_at: datetime


class StudySessionOut(Output):
    id: uuid.UUID
    activity_type: str
    topic_id: uuid.UUID | None
    goal_id: uuid.UUID | None
    started_at: datetime
    ended_at: datetime
    duration_seconds: int
