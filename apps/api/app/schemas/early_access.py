from __future__ import annotations

import re
from datetime import date
from typing import Literal

from pydantic import Field, field_validator, model_validator

from app.schemas.common import Input, Output

MainGoal = Literal["placements", "semester_exams", "new_skill", "other"]
_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_CODE = re.compile(r"^[A-Z0-9]{6,16}$")


class EarlyAccessCreate(Input):
    """The pre-launch interest form. Public: no sign-in needed."""

    email: str = Field(max_length=254)
    name: str = Field(min_length=1, max_length=120)
    college: str | None = Field(default=None, max_length=160, description="Optional: not every learner is at college")
    grad_year: int | None = Field(default=None, ge=1950, le=2100,
                                  description="Optional. Year of graduation, past or expected")
    main_goal: MainGoal
    target_month: date | None = Field(default=None, description="First placement drive or exam, any day of the month")
    open_to_call: bool = False
    is_adult: bool = Field(description="Must be true: StudyPilot is for people aged 18 or over")
    consent_contact: bool = Field(description="Must be true: agreement to be emailed about early access")
    consent_text: str = Field(min_length=1, max_length=1000, description="The exact consent wording shown")
    utm_source: str | None = None
    utm_medium: str | None = None
    utm_campaign: str | None = None
    utm_content: str | None = None
    referred_by_code: str | None = None
    website: str | None = Field(default=None, max_length=200, description="Leave empty. Spam trap.")

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        v = v.strip().lower()
        if not _EMAIL.match(v):
            raise ValueError("Enter a valid email address.")
        return v

    @field_validator("college")
    @classmethod
    def _college(cls, v: str | None) -> str | None:
        return (v or "").strip() or None

    @field_validator("utm_source", "utm_medium", "utm_campaign", "utm_content", mode="before")
    @classmethod
    def _utm(cls, v: object) -> str | None:
        # Attribution is best-effort: an odd tag is trimmed, never a reason to lose a sign-up.
        if not isinstance(v, str):
            return None
        v = v.strip()[:100]
        return v or None

    @field_validator("referred_by_code", mode="before")
    @classmethod
    def _ref(cls, v: object) -> str | None:
        if not isinstance(v, str):
            return None
        v = v.strip().upper()
        return v if _CODE.match(v) else None

    @field_validator("target_month")
    @classmethod
    def _first_of_month(cls, v: date | None) -> date | None:
        return v.replace(day=1) if v else None

    @model_validator(mode="after")
    def _consents(self) -> EarlyAccessCreate:
        if not self.is_adult:
            raise ValueError("StudyPilot's early access is for people aged 18 or over.")
        if not self.consent_contact:
            raise ValueError("Tick the box so we can email you about early access.")
        return self


class EarlyAccessOut(Output):
    referral_code: str = Field(description="Share /early-access?ref=CODE to bring a study partner")
    confirmation_email_sent: bool
    invited: bool = Field(description="True when this address can create an account now, without waiting")
