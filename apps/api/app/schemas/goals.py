from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import Field

from app.schemas.common import Input, LanguageCode, Output

GoalStatus = Literal["active", "paused", "archived", "completed"]
Level = Literal["beginner", "beginner_to_intermediate", "intermediate", "advanced"]


class GoalCreate(Input):
    title: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    target_outcome: str | None = Field(default=None, max_length=1000)
    current_level: Level = "beginner"
    exam_target: str | None = Field(default=None, max_length=200)
    target_date: date | None = None
    daily_minutes: int = Field(default=30, ge=5, le=600)
    preferred_language: LanguageCode = "en"
    include_practice: bool = True


class GoalUpdate(Input):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    target_outcome: str | None = Field(default=None, max_length=1000)
    current_level: Level | None = None
    exam_target: str | None = Field(default=None, max_length=200)
    target_date: date | None = None
    daily_minutes: int | None = Field(default=None, ge=5, le=600)
    preferred_language: LanguageCode | None = None
    include_practice: bool | None = None
    status: GoalStatus | None = None


class GoalOut(Output):
    id: uuid.UUID
    title: str
    description: str | None
    target_outcome: str | None
    current_level: str
    exam_target: str | None
    target_date: date | None
    daily_minutes: int
    preferred_language: str
    include_practice: bool
    status: str
    active_roadmap_id: uuid.UUID | None
    syllabus_id: uuid.UUID | None = None
    created_at: datetime
    updated_at: datetime
    plan_days: int = Field(description="Days to finish at daily_minutes (same rule as the MinutesPicker)")
