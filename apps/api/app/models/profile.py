from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, Integer, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, created_at, updated_at


class Profile(Base):
    __tablename__ = "profiles"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    email: Mapped[str | None] = mapped_column(Text)
    display_name: Mapped[str | None] = mapped_column(Text)
    class_label: Mapped[str | None] = mapped_column(Text)
    learning_level: Mapped[str] = mapped_column(Text, default="beginner")
    preferred_language: Mapped[str] = mapped_column(Text, default="en")
    timezone: Mapped[str] = mapped_column(Text, default="Asia/Kolkata")
    daily_minutes: Mapped[int] = mapped_column(Integer, default=30)
    theme: Mapped[str] = mapped_column(Text, default="system")
    avatar: Mapped[str | None] = mapped_column(Text)
    plan_tier: Mapped[str] = mapped_column(Text, default="free")
    preferences: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    onboarding_completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = created_at()
    updated_at: Mapped[datetime] = updated_at()
