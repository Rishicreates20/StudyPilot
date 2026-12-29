from __future__ import annotations

import uuid
from datetime import datetime

from app.schemas.common import Output
from app.schemas.misc import AskOut


class QuestionHistoryItem(Output):
    id: uuid.UUID
    question: str
    answer_preview: str
    grounded: bool
    topic_id: uuid.UUID | None
    topic_title: str | None
    section: str | None
    sources: list[str]
    created_at: datetime


class QuestionHistoryDetail(QuestionHistoryItem):
    answer: AskOut


class QuestionHistoryPage(Output):
    enabled: bool  # false until the server has a history database
    items: list[QuestionHistoryItem]
    related: list[QuestionHistoryItem]
    next_cursor: str | None = None
