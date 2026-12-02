from __future__ import annotations

import base64
import json
import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.core.errors import ValidationFailed

LanguageCode = Literal["en", "hi", "or"]


class Input(BaseModel):
    """Request bodies: unknown fields (including any attempt to pass user_id) are rejected."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Output(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Page[T](BaseModel):
    items: list[T]
    next_cursor: str | None = None


class JobAccepted(Output):
    job_id: uuid.UUID
    status: str
    status_url: str


class ErrorDetail(BaseModel):
    field: str
    issue: str


class ErrorBody(BaseModel):
    code: str
    message: str
    details: list[ErrorDetail] = Field(default_factory=list)
    correlation_id: str
    retryable: bool


class ErrorMetadata(BaseModel):
    timestamp: datetime
    request_id: str


class ErrorEnvelope(BaseModel):
    success: Literal[False] = False
    error: ErrorBody
    metadata: ErrorMetadata


def encode_cursor(ts: datetime, id_: uuid.UUID) -> str:
    raw = json.dumps([ts.isoformat(), str(id_)]).encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def decode_cursor(cursor: str | None) -> tuple[datetime, uuid.UUID] | None:
    if not cursor:
        return None
    try:
        pad = "=" * (-len(cursor) % 4)
        ts, id_ = json.loads(base64.urlsafe_b64decode(cursor + pad))
        return datetime.fromisoformat(ts), uuid.UUID(id_)
    except (ValueError, TypeError) as exc:
        raise ValidationFailed("The page cursor is invalid.", code="INVALID_CURSOR") from exc
