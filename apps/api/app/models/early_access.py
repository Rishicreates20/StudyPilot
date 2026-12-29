from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, Integer, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, created_at, updated_at, uuid_pk


class EarlyAccessSignup(Base):
    """Server-only: one row per email from the pre-launch interest form. See migrations/sql/0005_early_access.sql."""

    __tablename__ = "early_access_signups"

    id: Mapped[uuid.UUID] = uuid_pk()
    email: Mapped[str] = mapped_column(Text)
    name: Mapped[str] = mapped_column(Text)
    college: Mapped[str | None] = mapped_column(Text)
    grad_year: Mapped[int | None] = mapped_column(Integer)
    main_goal: Mapped[str] = mapped_column(Text)
    target_month: Mapped[date | None] = mapped_column(Date)
    open_to_call: Mapped[bool] = mapped_column(Boolean, default=False)
    is_adult: Mapped[bool] = mapped_column(Boolean)
    consent_contact: Mapped[bool] = mapped_column(Boolean)
    consent_text: Mapped[str] = mapped_column(Text)
    consent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    utm_source: Mapped[str | None] = mapped_column(Text)
    utm_medium: Mapped[str | None] = mapped_column(Text)
    utm_campaign: Mapped[str | None] = mapped_column(Text)
    utm_content: Mapped[str | None] = mapped_column(Text)
    referral_code: Mapped[str] = mapped_column(Text)
    referred_by_code: Mapped[str | None] = mapped_column(Text)
    confirm_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    invited_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    invite_email_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cohort: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = created_at()
    updated_at: Mapped[datetime] = updated_at()
