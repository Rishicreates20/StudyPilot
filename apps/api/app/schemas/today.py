from __future__ import annotations

import uuid
from datetime import date
from typing import Literal

from pydantic import Field

from app.schemas.common import Input, Output


class TodayLessonOut(Output):
    topic_id: uuid.UUID
    topic_title: str
    module_title: str
    goal_id: uuid.UUID
    goal_title: str
    estimated_minutes: int
    status: Literal["upcoming", "active", "completed"]
    source: Literal["auto", "added"] = Field(description="auto = from the learner's usual pace; added = picked with +")


class TodayPlan(Output):
    date: date
    items: list[TodayLessonOut]
    completed: int
    total_minutes: int
    can_add: int = Field(description="How many more lessons + can add today (0 = roadmap finished or day full)")
    lessons_per_day: int = Field(description="Learned pace: average lessons a day over the last two weeks of plans")
    pace_days_observed: int = Field(description="Days the pace was learned from (0 = default of 1)")


class TodayAdd(Input):
    count: int = Field(default=1, ge=1, le=5)
    goal_id: uuid.UUID | None = Field(default=None, description="Take lessons from this goal (default: Today's goal)")
