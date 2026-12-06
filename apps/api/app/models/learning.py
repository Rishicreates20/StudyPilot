from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import Boolean, Computed, Date, DateTime, ForeignKey, Integer, Text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, created_at, updated_at, uuid_pk


class Goal(Base):
    __tablename__ = "goals"

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    title: Mapped[str] = mapped_column(Text)
    description: Mapped[str | None] = mapped_column(Text)
    target_outcome: Mapped[str | None] = mapped_column(Text)
    current_level: Mapped[str] = mapped_column(Text, default="beginner")
    exam_target: Mapped[str | None] = mapped_column(Text)
    target_date: Mapped[date | None] = mapped_column(Date)
    daily_minutes: Mapped[int] = mapped_column(Integer, default=30)
    preferred_language: Mapped[str] = mapped_column(Text, default="en")
    include_practice: Mapped[bool] = mapped_column(Boolean, default=True)
    status: Mapped[str] = mapped_column(Text, default="active")
    active_roadmap_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    syllabus_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    created_at: Mapped[datetime] = created_at()
    updated_at: Mapped[datetime] = updated_at()


class Roadmap(Base):
    __tablename__ = "roadmaps"

    id: Mapped[uuid.UUID] = uuid_pk()
    goal_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    version: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(Text, default="draft")
    title: Mapped[str] = mapped_column(Text)
    summary: Mapped[str | None] = mapped_column(Text)
    total_minutes: Mapped[int] = mapped_column(Integer, default=0)
    origin: Mapped[str] = mapped_column(Text, default="generated")
    parent_roadmap_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    model_metadata: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    generated_at: Mapped[datetime] = created_at()
    activated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    modules: Mapped[list[RoadmapModule]] = relationship(
        order_by="RoadmapModule.position", lazy="raise", viewonly=True,
        primaryjoin="Roadmap.id == foreign(RoadmapModule.roadmap_id)",
    )


class RoadmapModule(Base):
    __tablename__ = "roadmap_modules"

    id: Mapped[uuid.UUID] = uuid_pk()
    roadmap_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    title: Mapped[str] = mapped_column(Text)
    description: Mapped[str | None] = mapped_column(Text)
    position: Mapped[int] = mapped_column(Integer)
    estimated_minutes: Mapped[int] = mapped_column(Integer, default=0)

    topics: Mapped[list[RoadmapTopic]] = relationship(
        order_by="RoadmapTopic.position", lazy="raise", viewonly=True,
        primaryjoin="RoadmapModule.id == foreign(RoadmapTopic.module_id)",
    )


class RoadmapTopic(Base):
    __tablename__ = "roadmap_topics"

    id: Mapped[uuid.UUID] = uuid_pk()
    module_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    roadmap_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("roadmaps.id"))
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    title: Mapped[str] = mapped_column(Text)
    objective: Mapped[str] = mapped_column(Text, default="")
    difficulty: Mapped[str] = mapped_column(Text, default="medium")
    position: Mapped[int] = mapped_column(Integer)
    estimated_minutes: Mapped[int] = mapped_column(Integer, default=30)
    prerequisites: Mapped[list[uuid.UUID]] = mapped_column(ARRAY(UUID(as_uuid=True)), default=list)
    milestone: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text, default="upcoming")
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Lesson(Base):
    __tablename__ = "lessons"

    id: Mapped[uuid.UUID] = uuid_pk()
    topic_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    version: Mapped[int] = mapped_column(Integer)
    mode: Mapped[str] = mapped_column(Text, default="standard")
    language: Mapped[str] = mapped_column(Text, default="en")
    content: Mapped[dict[str, Any]] = mapped_column(JSONB)
    source_document_ids: Mapped[list[uuid.UUID]] = mapped_column(ARRAY(UUID(as_uuid=True)), default=list)
    model_metadata: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    created_at: Mapped[datetime] = created_at()


class StudySession(Base):
    __tablename__ = "study_sessions"

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    topic_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    goal_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    activity_type: Mapped[str] = mapped_column(Text)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    duration_seconds: Mapped[int] = mapped_column(
        Integer, Computed("greatest(0, extract(epoch from (ended_at - started_at))::int)"), nullable=True
    )
    created_at: Mapped[datetime] = created_at()
