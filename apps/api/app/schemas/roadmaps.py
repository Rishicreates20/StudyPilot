from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field

from app.schemas.common import Input, Output


class RoadmapGenerate(Input):
    goal_id: uuid.UUID
    instructions: str | None = Field(default=None, max_length=1000,
                                     description="Optional learner notes, e.g. 'focus on graphs'")
    document_ids: list[uuid.UUID] = Field(default_factory=list, max_length=10,
                                          description="Syllabus or notes to shape the plan")


class TopicOut(Output):
    id: uuid.UUID
    title: str
    objective: str
    difficulty: str
    position: int
    estimated_minutes: int
    prerequisites: list[uuid.UUID]
    milestone: str | None
    status: str
    started_at: datetime | None
    completed_at: datetime | None
    mastery_score: float | None = None
    mastery_band: str = "not-assessed"


class ModuleOut(Output):
    id: uuid.UUID
    title: str
    description: str | None
    position: int
    estimated_minutes: int
    topics: list[TopicOut]


class GenerationInfo(Output):
    origin: str
    provider: str | None = None
    model: str | None = None
    prompt_version: str | None = None
    schema_version: str | None = None


class RoadmapOut(Output):
    id: uuid.UUID
    goal_id: uuid.UUID
    version: int
    status: str
    title: str
    summary: str | None
    total_minutes: int
    plan_days: int
    progress_percent: int
    generated_at: datetime
    activated_at: datetime | None
    generation: GenerationInfo
    modules: list[ModuleOut]


class RoadmapVersionOut(Output):
    id: uuid.UUID
    version: int
    status: str
    title: str
    origin: str
    total_minutes: int
    generated_at: datetime
    activated_at: datetime | None


class TopicEdit(Input):
    id: uuid.UUID | None = Field(default=None, description="Existing topic id; omit for a new topic")
    key: str | None = Field(default=None, max_length=40, description="Client key for new topics' prerequisites")
    title: str = Field(min_length=2, max_length=160)
    objective: str = Field(default="", max_length=400)
    difficulty: Literal["easy", "medium", "hard"] = "medium"
    estimated_minutes: int = Field(ge=5, le=600)
    prerequisites: list[str] = Field(default_factory=list, max_length=10,
                                     description="Topic ids (existing) or keys (new) in this roadmap")
    milestone: str | None = Field(default=None, max_length=200)


class ModuleEdit(Input):
    title: str = Field(min_length=2, max_length=160)
    description: str | None = Field(default=None, max_length=600)
    topics: list[TopicEdit] = Field(min_length=1, max_length=15)


class RoadmapEdit(Input):
    """Edits never overwrite history: they create a new draft version derived from this one."""

    title: str = Field(min_length=2, max_length=200)
    summary: str | None = Field(default=None, max_length=1000)
    modules: list[ModuleEdit] = Field(min_length=1, max_length=12)


class TopicProgressUpdate(Input):
    status: Literal["active", "completed"]
