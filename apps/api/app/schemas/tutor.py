from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field, model_validator

from app.schemas.common import Input, Output
from app.schemas.misc import CitationOut


class TutorMessageIn(Input):
    """One message to the tutor. The chat belongs to a topic's lesson, to one document, or to neither (the Vault)."""

    message: str = Field(min_length=1, max_length=2000)
    topic_id: uuid.UUID | None = None
    lesson_mode: Literal["simpler", "standard", "deep_dive"] = Field(
        default="standard", description="The depth of the lesson on screen")
    document_id: uuid.UUID | None = None
    section_id: str | None = Field(default=None, max_length=40, description="The study-notes section on screen")
    quote: str | None = Field(default=None, max_length=600, description="Text the learner selected on screen")

    @model_validator(mode="after")
    def _one_place(self) -> TutorMessageIn:
        if self.topic_id and self.document_id:
            raise ValueError("Send topic_id or document_id, not both.")
        return self


class TutorTurn(Output):
    id: uuid.UUID
    question: str
    quote: str | None
    answer: str
    citations: list[CitationOut]
    created_at: datetime


class TutorThread(Output):
    enabled: bool = Field(description="false when chats aren't being saved on this server")
    turns: list[TutorTurn]


class TutorDone(Output):
    """The data of the stream's last event, `done`."""

    history_id: uuid.UUID | None
    citations: list[CitationOut]
