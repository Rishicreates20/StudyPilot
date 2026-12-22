from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Any, Literal

from pydantic import Field, HttpUrl

from app.schemas.common import Input, LanguageCode, Output

DocumentKind = Literal["note", "video", "link", "assignment"]
TOPIC_NOTE = "The roadmap topic this source is for. Also sets goal_id to that topic's goal."


class UploadRequest(Input):
    filename: str = Field(min_length=1, max_length=255)
    mime_type: str = Field(max_length=120)
    size_bytes: int = Field(gt=0)
    kind: Literal["note", "assignment"] = "note"
    title: str | None = Field(default=None, max_length=300)
    due_date: date | None = None
    goal_id: uuid.UUID | None = None
    topic_id: uuid.UUID | None = Field(default=None, description=TOPIC_NOTE)
    language: LanguageCode | None = None


class TextSourceCreate(Input):
    title: str = Field(min_length=1, max_length=300)
    text: str = Field(min_length=1, max_length=200_000)
    kind: Literal["note", "assignment"] = "note"
    due_date: date | None = None
    goal_id: uuid.UUID | None = None
    topic_id: uuid.UUID | None = Field(default=None, description=TOPIC_NOTE)
    language: LanguageCode | None = None


class LinkSourceCreate(Input):
    url: HttpUrl
    title: str | None = Field(default=None, max_length=300)
    goal_id: uuid.UUID | None = None
    topic_id: uuid.UUID | None = Field(default=None, description=TOPIC_NOTE)
    language: LanguageCode | None = None


class DocumentUpdate(Input):
    title: str | None = Field(default=None, min_length=1, max_length=300)
    due_date: date | None = None
    assignment_done: bool | None = None
    goal_id: uuid.UUID | None = None
    topic_id: uuid.UUID | None = Field(default=None, description=TOPIC_NOTE)


class SignedUploadOut(Output):
    url: str
    token: str | None
    path: str
    method: str
    expires_in: int


class DocumentOut(Output):
    id: uuid.UUID
    kind: str
    source_type: str
    title: str
    filename: str | None
    mime_type: str | None
    size_bytes: int | None
    external_url: str | None
    due_date: date | None
    assignment_done: bool
    language: str | None
    status: str
    failure_code: str | None
    failure_message: str | None
    page_count: int | None
    chunk_count: int
    goal_id: uuid.UUID | None
    topic_id: uuid.UUID | None
    metadata: dict[str, Any] = Field(validation_alias="metadata_")
    created_at: datetime
    updated_at: datetime


class UploadSessionOut(Output):
    document: DocumentOut
    upload: SignedUploadOut
    parts: list[SignedUploadOut] = Field(
        default_factory=list, description="Large files: upload byte range i*part_size_bytes.. to parts[i]. "
                                          "When empty, upload the whole file to `upload`.")
    part_size_bytes: int | None = None


class DocumentStatusOut(Output):
    id: uuid.UUID
    status: str
    failure_code: str | None
    failure_message: str | None
    chunk_count: int
    page_count: int | None
    job_id: uuid.UUID | None
    job_status: str | None
    progress: int
    retryable: bool


class DocumentCreatedOut(Output):
    document: DocumentOut
    job_id: uuid.UUID | None


class DownloadOut(Output):
    url: str
    expires_in: int
    parts: list[str] = Field(default_factory=list,
                             description="Large files are stored in parts: fetch these in order and join them.")
