from __future__ import annotations

import datetime as dt
import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.common import Input, LanguageCode, Output

Weekday = Literal["mon", "tue", "wed", "thu", "fri", "sat", "sun"]


class ReminderSettings(BaseModel):
    model_config = ConfigDict(extra="forbid")
    enabled: bool = False
    time: dt.time | None = None
    days: list[Weekday] = Field(default_factory=list, max_length=7)


class StudyPreferences(BaseModel):
    model_config = ConfigDict(extra="forbid")
    sound_effects: bool = True
    show_streak: bool = True
    auto_play_next_lesson: bool = False
    use_my_documents_in_lessons: bool = True
    review_missed_questions: bool = True
    # Low-bandwidth mode (blueprint v1.1 P3): text first, small thumbnails, videos only on request, data estimates.
    low_bandwidth: bool = False
    reminders: ReminderSettings = Field(default_factory=ReminderSettings)


class ProfileOut(Output):
    id: uuid.UUID
    email: str | None
    display_name: str | None
    class_label: str | None
    learning_level: str
    preferred_language: str
    timezone: str
    daily_minutes: int
    theme: str
    avatar: str | None
    plan_tier: str
    preferences: StudyPreferences
    onboarding_completed_at: datetime | None
    created_at: datetime
    updated_at: datetime

    @field_validator("preferences", mode="before")
    @classmethod
    def _prefs(cls, v):  # type: ignore[no-untyped-def]
        return StudyPreferences.model_validate(v or {})


class ProfileUpdate(Input):
    display_name: str | None = Field(default=None, max_length=80)
    class_label: str | None = Field(default=None, max_length=80)
    learning_level: Literal["beginner", "intermediate", "advanced"] | None = None
    preferred_language: LanguageCode | None = None
    timezone: str | None = Field(default=None, max_length=64)
    daily_minutes: int | None = Field(default=None, ge=5, le=600)
    theme: Literal["light", "dark", "system"] | None = None
    avatar: Literal["student", "mentor", "book", "plane", "trophy", "bulb", "target"] | None = None
    preferences: StudyPreferences | None = None
    onboarding_completed: bool | None = None

    @field_validator("timezone")
    @classmethod
    def _tz(cls, v: str | None) -> str | None:
        if v is None:
            return v
        from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

        try:
            ZoneInfo(v)
        except (ZoneInfoNotFoundError, ValueError) as exc:
            raise ValueError("unknown time zone") from exc
        return v


class UsageAllowance(Output):
    used: int
    limit: int | None = Field(description="Daily allowance; null when unlimited")
    remaining: int | None


class UsageOut(Output):
    ai_generations: UsageAllowance = Field(description="Roadmaps, lessons, quizzes, flashcards and tutor answers")
    video_searches: UsageAllowance = Field(description="Live video searches (cached results are free)")
    ai_per_minute: int | None = Field(description="Per-minute AI limit; null when unlimited")
    resets_at: datetime = Field(description="When today's allowances reset (midnight in the app's time zone)")
