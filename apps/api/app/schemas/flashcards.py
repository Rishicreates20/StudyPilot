from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field, model_validator

from app.schemas.common import Input, LanguageCode, Output


class FlashcardCreate(Input):
    front: str = Field(min_length=1, max_length=2000)
    back: str = Field(min_length=1, max_length=4000)
    deck: str = Field(default="General", max_length=120)
    topic_id: uuid.UUID | None = None
    language: LanguageCode = "en"


class FlashcardUpdate(Input):
    front: str | None = Field(default=None, min_length=1, max_length=2000)
    back: str | None = Field(default=None, min_length=1, max_length=4000)
    deck: str | None = Field(default=None, max_length=120)
    suspended: bool | None = None


class FlashcardGenerate(Input):
    topic_id: uuid.UUID | None = None
    lesson_id: uuid.UUID | None = None
    document_id: uuid.UUID | None = None
    count: int = Field(default=8, ge=1, le=30)
    language: LanguageCode | None = None

    @model_validator(mode="after")
    def _src(self) -> FlashcardGenerate:
        if not (self.topic_id or self.lesson_id or self.document_id):
            raise ValueError("provide topic_id, lesson_id or document_id")
        return self


class ReviewIn(Input):
    rating: Literal["again", "hard", "good", "easy"]
    reviewed_at: datetime | None = Field(default=None, description="Client time of the review (offline sync); "
                                                                   "clamped to the server clock")


class FlashcardOut(Output):
    id: uuid.UUID
    deck: str
    front: str
    back: str
    language: str
    origin: str
    topic_id: uuid.UUID | None
    document_id: uuid.UUID | None
    state: str
    due_at: datetime
    interval_days: float
    repetitions: int
    lapses: int
    last_reviewed_at: datetime | None
    suspended: bool
    created_at: datetime
    next_intervals: dict[str, str] = Field(default_factory=dict,
                                           description="RatingDock labels, e.g. {'again': '< 1 hr', 'good': '3d'}")


class DueQueueOut(Output):
    items: list[FlashcardOut]
    due_count: int
    new_count: int


class ReviewResultOut(Output):
    card: FlashcardOut
    review_id: uuid.UUID
    rating: str
    interval_days: float
    next_due_at: datetime


class ReviewLogOut(Output):
    id: uuid.UUID
    rating: str
    scheduler: str
    reviewed_at: datetime
    prev_interval_days: float
    interval_days: float
    due_at: datetime
