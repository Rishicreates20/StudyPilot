from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import Field

from app.schemas.common import Input, Output
from app.schemas.misc import MasteryDistribution


class ShareLinkCreate(Input):
    goal_id: uuid.UUID
    show_name: bool = Field(default=True, description="Show the learner's first name on the card")


class ShareLinkOut(Output):
    id: uuid.UUID
    goal_id: uuid.UUID
    token: str
    show_name: bool
    view_count: int
    created_at: datetime
    url: str = Field(description="Public page for this card on the web app")


class ShareModule(Output):
    title: str
    topics_total: int
    topics_completed: int


class ShareCardOut(Output):
    """What anyone with the link can see. Deliberately small: no email, no quiz answers, no notes."""

    learner_name: str | None
    goal_title: str
    progress_percent: int
    topics_completed: int
    topics_total: int
    minutes_studied: int
    streak_days: int
    best_streak_days: int
    mastery: MasteryDistribution
    modules: list[ShareModule]
    started_at: datetime
    updated_at: datetime


class CronRunOut(Output):
    considered: int
    sent_email: int
    sent_in_app: int
    skipped: int
    failed: int
