from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import Boolean, DateTime, Float, Integer, Numeric, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, created_at, updated_at, uuid_pk


class TopicMastery(Base):
    __tablename__ = "topic_mastery"

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    topic_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    mastery_score: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=0)
    band: Mapped[str] = mapped_column(Text)
    confidence: Mapped[Decimal] = mapped_column(Numeric(4, 3), default=0)
    questions_answered: Mapped[int] = mapped_column(Integer, default=0)
    evidence: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    method_version: Mapped[str] = mapped_column(Text)
    updated_at: Mapped[datetime] = updated_at()


class Recommendation(Base):
    __tablename__ = "recommendations"

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    goal_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    topic_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    action: Mapped[str] = mapped_column(Text)
    reason: Mapped[str] = mapped_column(Text)
    evidence: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    status: Mapped[str] = mapped_column(Text, default="pending")
    created_at: Mapped[datetime] = created_at()
    updated_at: Mapped[datetime] = updated_at()


class Flashcard(Base):
    __tablename__ = "flashcards"

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    topic_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    document_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    deck: Mapped[str] = mapped_column(Text, default="General")
    front: Mapped[str] = mapped_column(Text)
    back: Mapped[str] = mapped_column(Text)
    language: Mapped[str] = mapped_column(Text, default="en")
    origin: Mapped[str] = mapped_column(Text, default="user")
    state: Mapped[str] = mapped_column(Text, default="new")
    due_at: Mapped[datetime] = created_at()
    interval_days: Mapped[Decimal] = mapped_column(Numeric(8, 3), default=0)
    stability: Mapped[float | None] = mapped_column(Float)
    difficulty: Mapped[float | None] = mapped_column(Float)
    ease_factor: Mapped[Decimal] = mapped_column(Numeric(4, 2), default=Decimal("2.50"))
    repetitions: Mapped[int] = mapped_column(Integer, default=0)
    lapses: Mapped[int] = mapped_column(Integer, default=0)
    last_reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    suspended: Mapped[bool] = mapped_column(Boolean, default=False)
    # Set for origin="quiz_miss": the quiz question this card was made from (one card per learner and question).
    source_question_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    created_at: Mapped[datetime] = created_at()
    updated_at: Mapped[datetime] = updated_at()


class FlashcardReview(Base):
    __tablename__ = "flashcard_reviews"

    id: Mapped[uuid.UUID] = uuid_pk()
    flashcard_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    rating: Mapped[str] = mapped_column(Text)
    scheduler: Mapped[str] = mapped_column(Text)
    reviewed_at: Mapped[datetime] = created_at()
    prev_interval_days: Mapped[Decimal] = mapped_column(Numeric(8, 3))
    interval_days: Mapped[Decimal] = mapped_column(Numeric(8, 3))
    due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    state_before: Mapped[dict[str, Any]] = mapped_column(JSONB)
    state_after: Mapped[dict[str, Any]] = mapped_column(JSONB)
