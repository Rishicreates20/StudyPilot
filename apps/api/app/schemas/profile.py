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


class LearnerContextSettings(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["student", "learner", "professional", "employee"] = "student"
    exam_or_certification: str = Field(default="", max_length=160)
    target_company: str = Field(default="", max_length=160)
    role_or_apprenticeship: str = Field(default="", max_length=160)
    learning_goals: str = Field(default="", max_length=400)
    preferred_subjects: list[str] = Field(default_factory=list, max_length=16)
    skill_level: Literal["beginner", "intermediate", "advanced"] = "beginner"


class StudyPreferences(BaseModel):
    model_config = ConfigDict(extra="forbid")
    sound_effects: bool = True
    show_streak: bool = True
    auto_play_next_lesson: bool = False
    use_my_documents_in_lessons: bool = True
    review_missed_questions: bool = True
    # Low-bandwidth mode (blueprint v1.1 P3): text first, small thumbnails, videos only on request, data estimates.
    low_bandwidth: bool = False
    # First-visit tours this learner has finished or skipped, so they don't start again on another device.
    tours_seen: list[Literal["lesson", "today"]] = Field(default_factory=list, max_length=8)
    reminders: ReminderSettings = Field(default_factory=ReminderSettings)
    learning_context: LearnerContextSettings = Field(default_factory=LearnerContextSettings)


_STATUS_LABELS = {"student": "student", "learner": "self-directed learner",
                  "professional": "working professional", "employee": "employee preparing for training"}


def format_learner_context(preferences: dict | None) -> list[str]:
    """The learner's saved preparation profile as prompt lines, so every generator tailors to it.

    Free text the learner typed goes inside an untrusted block (it is data, never an instruction). Returns nothing
    when the learner hasn't told us what they're preparing for, so a default "student" never steers the content.
    """
    raw = (preferences or {}).get("learning_context")
    if not isinstance(raw, dict):
        return []

    def text(key: str) -> str:
        return " ".join(str(raw.get(key) or "").split())[:400]

    subjects = raw.get("preferred_subjects")
    subjects = [s[:80] for s in (" ".join(str(x).split()) for x in subjects[:16]) if s] \
        if isinstance(subjects, list) else []
    fields = [
        ("Target exam or certification", text("exam_or_certification")),
        ("Target company or organisation", text("target_company")),
        ("Target role or apprenticeship", text("role_or_apprenticeship")),
        ("Preparation goals", text("learning_goals")),
        ("Preferred subjects/topics", ", ".join(subjects)),
    ]
    status = str(raw.get("status") or "").strip()
    status = status if status in _STATUS_LABELS else ""
    level = str(raw.get("skill_level") or "").strip()
    level = level if level in ("beginner", "intermediate", "advanced") else ""
    described = any(v for _, v in fields)
    # "student" and "beginner" are the defaults, so on their own they don't show the learner chose anything.
    if not described and status in ("", "student") and level in ("", "beginner"):
        return []
    lines = [f"Learner status: {_STATUS_LABELS[status]}"] if status else []
    if level:
        lines.append(f"Self-reported skill level: {level}")
    if not described:
        return lines
    from app.ai.prompts.base import untrusted_block

    profile = "\n".join(f"{k}: {v}" for k, v in fields if v)
    return [*lines, "Learner preparation profile (tailor to it, see PERSONALISATION):",
            untrusted_block("learner_profile", profile)]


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
    ai_generations: UsageAllowance = Field(description="Roadmaps, lessons, quizzes and flashcards")
    tutor_messages: UsageAllowance = Field(description="Messages to the live tutor")
    video_searches: UsageAllowance = Field(description="Live video searches (cached results are free)")
    ai_per_minute: int | None = Field(description="Per-minute AI limit; null when unlimited")
    resets_at: datetime = Field(description="When today's allowances reset (midnight in the app's time zone)")
