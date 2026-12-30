from __future__ import annotations

import math
import re
import unicodedata
import uuid
from datetime import date
from pathlib import PurePosixPath
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, Query, Request, Response, UploadFile, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError, ConflictError, QuotaExceeded, ValidationFailed
from app.core.security import CurrentUser, get_current_user, get_db, upload_rate_limit
from app.models import Document, Goal, Job, Roadmap, RoadmapTopic
from app.modules.common import enqueue_job, get_owned
from app.schemas.common import Page, decode_cursor, encode_cursor
from app.schemas.documents import (
    DocumentCreatedOut,
    DocumentOut,
    DocumentStatusOut,
    DocumentUpdate,
    DownloadOut,
    LinkSourceCreate,
    SignedUploadOut,
    TextSourceCreate,
    UploadRequest,
    UploadSessionOut,
)
from app.services.doc_files import part_paths, stored_paths
from app.services.extraction import ALLOWED_MIME, EXTENSIONS, sniff_matches, youtube_video_id
from app.services.storage import LocalStorage, StorageNotFound, get_storage
from app.services.youtube import oembed_title
from app.workers import inline

router = APIRouter(prefix="/documents", tags=["documents"])


class UnsupportedFile(AppError):
    status_code = 415
    code = "UNSUPPORTED_FILE_TYPE"
    message = "Upload a PDF, Word (.docx), text, Markdown, PNG, JPEG or WebP file."


def _safe_filename(name: str) -> str:
    name = unicodedata.normalize("NFC", PurePosixPath(name.replace("\\", "/")).name)
    name = re.sub(r"[^\w.\- ]", "_", name, flags=re.UNICODE).strip(" .") or "file"
    return name[:120]


def _validate_file(filename: str, mime_type: str, size: int) -> str:
    settings = get_settings()
    source_type = ALLOWED_MIME.get(mime_type.split(";")[0].strip().lower())
    if source_type is None:
        raise UnsupportedFile()
    ext = PurePosixPath(filename).suffix.lower()
    if ext not in EXTENSIONS[source_type]:
        raise UnsupportedFile("The file extension doesn't match its type.", code="EXTENSION_MISMATCH")
    if size > settings.max_upload_bytes:
        raise ValidationFailed(f"Files can be up to {settings.max_upload_bytes // (1024 * 1024)} MB.",
                               code="FILE_TOO_LARGE", status_code=413)
    return source_type


async def _check_quota(db: AsyncSession, user_id: uuid.UUID) -> None:
    n = (await db.execute(select(func.count()).select_from(Document).where(Document.user_id == user_id))).scalar_one()
    if n >= get_settings().max_documents_per_user:
        raise QuotaExceeded("You've reached the maximum number of sources. Delete some to add more.")


async def _check_place(db: AsyncSession, goal_id: uuid.UUID | None, topic_id: uuid.UUID | None,
                       user_id: uuid.UUID) -> uuid.UUID | None:
    """Check the goal and topic a source is filed under belong to the learner. Returns the goal to store: a topic
    always brings its own goal, so the two can't disagree."""
    if topic_id:
        topic = await get_owned(db, RoadmapTopic, topic_id, user_id, what="topic")
        return (await db.execute(select(Roadmap.goal_id).where(Roadmap.id == topic.roadmap_id))).scalar_one()
    if goal_id:
        await get_owned(db, Goal, goal_id, user_id, what="goal")
    return goal_id


async def _queue_ingest(db: AsyncSession, doc: Document) -> Job:
    doc.status = "queued"
    doc.failure_code = doc.failure_message = None
    job = await enqueue_job(db, user_id=doc.user_id, job_type="document_ingest",
                            payload={"document_id": str(doc.id)}, dedupe_key=f"ingest:{doc.id}")
    await db.flush()
    await db.refresh(doc)
    return job


@router.post("/upload", response_model=UploadSessionOut, status_code=status.HTTP_201_CREATED,
             dependencies=[Depends(upload_rate_limit)])
async def create_upload(body: UploadRequest, user: CurrentUser = Depends(get_current_user),
                        db: AsyncSession = Depends(get_db)) -> UploadSessionOut:
    """Step 1 of a direct-to-storage upload: returns a signed upload URL into the private bucket. PUT the file
    there, then call POST /documents/{id}/complete to start processing. Files bigger than `part_size_bytes` get
    one URL per byte range in `parts` (storage caps the size of one object); they're joined when read."""
    source_type = _validate_file(body.filename, body.mime_type, body.size_bytes)
    await _check_quota(db, user.id)
    goal_id = await _check_place(db, body.goal_id, body.topic_id, user.id)
    doc_id = uuid.uuid4()
    fname = _safe_filename(body.filename)
    path = f"{user.id}/{doc_id}/{fname}"
    part_size = get_settings().upload_part_bytes
    n_parts = max(1, math.ceil(body.size_bytes / part_size))
    doc = Document(id=doc_id, user_id=user.id, goal_id=goal_id, topic_id=body.topic_id, kind=body.kind,
                   source_type=source_type, title=body.title or PurePosixPath(fname).stem[:300] or "Untitled",
                   filename=fname, mime_type=body.mime_type, size_bytes=body.size_bytes, storage_path=path,
                   due_date=body.due_date, language=body.language, status="awaiting_upload",
                   metadata_={"parts": n_parts} if n_parts > 1 else {})
    db.add(doc)
    await db.flush()
    await db.refresh(doc)
    storage, bucket = get_storage(), get_settings().storage_bucket_documents
    signed = [await storage.create_signed_upload(bucket, p) for p in part_paths(path, doc.metadata_)]
    outs = [SignedUploadOut(url=x.url, token=x.token, path=x.path, method=x.method, expires_in=x.expires_in)
            for x in signed]
    return UploadSessionOut(document=DocumentOut.model_validate(doc), upload=outs[0],
                            parts=outs if n_parts > 1 else [], part_size_bytes=part_size if n_parts > 1 else None)


@router.post("/{document_id}/complete", response_model=DocumentCreatedOut, status_code=status.HTTP_202_ACCEPTED)
async def complete_upload(document_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                          db: AsyncSession = Depends(get_db)) -> DocumentCreatedOut:
    doc = await get_owned(db, Document, document_id, user.id, lock=True, what="document")
    if doc.status != "awaiting_upload":
        raise ConflictError("This upload was already completed.", code="UPLOAD_ALREADY_COMPLETED")
    job = await _queue_ingest(db, doc)
    return DocumentCreatedOut(document=DocumentOut.model_validate(doc), job_id=job.id)


@router.post("/file", response_model=DocumentCreatedOut, status_code=status.HTTP_202_ACCEPTED,
             dependencies=[Depends(upload_rate_limit)])
async def upload_file(
    file: UploadFile = File(...),
    kind: Literal["note", "assignment"] = Form("note"),
    title: str | None = Form(None, max_length=300),
    due_date: date | None = Form(None),
    goal_id: uuid.UUID | None = Form(None),
    topic_id: uuid.UUID | None = Form(None),
    language: Literal["en", "hi", "or"] | None = Form(None),
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DocumentCreatedOut:
    """Multipart upload through the API (simpler for small files). Size, type and file signature are checked."""
    settings = get_settings()
    mime = (file.content_type or "application/octet-stream").lower()
    fname = _safe_filename(file.filename or "file")
    data = await file.read(settings.max_upload_bytes + 1)
    source_type = _validate_file(fname, mime, len(data))
    if not data:
        raise ValidationFailed("The file is empty.", code="FILE_EMPTY")
    if not sniff_matches(source_type, data[:4096]):
        raise UnsupportedFile("The file's contents don't match its type.", code="FILE_SIGNATURE_MISMATCH")
    await _check_quota(db, user.id)
    goal_id = await _check_place(db, goal_id, topic_id, user.id)
    doc_id = uuid.uuid4()
    path = f"{user.id}/{doc_id}/{fname}"
    await get_storage().upload(settings.storage_bucket_documents, path, data, mime)
    doc = Document(id=doc_id, user_id=user.id, goal_id=goal_id, topic_id=topic_id, kind=kind, source_type=source_type,
                   title=(title or PurePosixPath(fname).stem or "Untitled")[:300], filename=fname, mime_type=mime,
                   size_bytes=len(data), storage_path=path, due_date=due_date, language=language, status="uploaded")
    db.add(doc)
    await db.flush()
    job = await _queue_ingest(db, doc)
    return DocumentCreatedOut(document=DocumentOut.model_validate(doc), job_id=job.id)


@router.post("/text", response_model=DocumentCreatedOut, status_code=status.HTTP_202_ACCEPTED,
             dependencies=[Depends(upload_rate_limit)])
async def create_text(body: TextSourceCreate, user: CurrentUser = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)) -> DocumentCreatedOut:
    """Pasted notes ("Paste your class notes here…")."""
    settings = get_settings()
    await _check_quota(db, user.id)
    goal_id = await _check_place(db, body.goal_id, body.topic_id, user.id)
    doc_id = uuid.uuid4()
    data = body.text.encode("utf-8")
    path = f"{user.id}/{doc_id}/notes.txt"
    await get_storage().upload(settings.storage_bucket_documents, path, data, "text/plain; charset=utf-8")
    doc = Document(id=doc_id, user_id=user.id, goal_id=goal_id, topic_id=body.topic_id, kind=body.kind,
                   source_type="text", title=body.title, filename="notes.txt", mime_type="text/plain",
                   size_bytes=len(data), storage_path=path, due_date=body.due_date, language=body.language,
                   status="uploaded")
    db.add(doc)
    await db.flush()
    job = await _queue_ingest(db, doc)
    return DocumentCreatedOut(document=DocumentOut.model_validate(doc), job_id=job.id)


@router.post("/link", response_model=DocumentCreatedOut, status_code=status.HTTP_202_ACCEPTED,
             dependencies=[Depends(upload_rate_limit)])
async def create_link(body: LinkSourceCreate, user: CurrentUser = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)) -> DocumentCreatedOut:
    """A YouTube video (transcript is indexed) or a web article / PDF link (page text is indexed)."""
    url = str(body.url)
    await _check_quota(db, user.id)
    goal_id = await _check_place(db, body.goal_id, body.topic_id, user.id)
    vid = youtube_video_id(url)
    if vid:
        canonical = f"https://www.youtube.com/watch?v={vid}"
        title = body.title or await oembed_title(canonical) or url[:300]
        doc = Document(user_id=user.id, goal_id=goal_id, topic_id=body.topic_id, kind="video", source_type="youtube",
                       title=title, external_url=canonical, language=body.language,
                       status="uploaded", metadata_={"video_id": vid})
    else:
        if body.url.scheme not in ("http", "https"):
            raise ValidationFailed("Use an http or https link.", code="UNSAFE_URL")
        doc = Document(user_id=user.id, goal_id=goal_id, topic_id=body.topic_id, kind="link", source_type="url",
                       title=body.title or (body.url.host or "Link"), external_url=url, language=body.language,
                       status="uploaded", metadata_={"host": body.url.host})
    db.add(doc)
    await db.flush()
    job = await _queue_ingest(db, doc)
    return DocumentCreatedOut(document=DocumentOut.model_validate(doc), job_id=job.id)


@router.get("", response_model=Page[DocumentOut])
async def list_documents(
    kind: Literal["note", "video", "link", "assignment"] | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
    goal_id: uuid.UUID | None = None,
    topic_id: uuid.UUID | None = None,
    q: str | None = Query(default=None, max_length=100, description="Search titles"),
    limit: int = Query(default=20, ge=1, le=100),
    cursor: str | None = None,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Page[DocumentOut]:
    stmt = select(Document).where(Document.user_id == user.id)
    if kind:
        stmt = stmt.where(Document.kind == kind)
    if status_filter:
        stmt = stmt.where(Document.status == status_filter)
    if goal_id:
        stmt = stmt.where(Document.goal_id == goal_id)
    if topic_id:
        stmt = stmt.where(Document.topic_id == topic_id)
    if q:
        stmt = stmt.where(Document.title.ilike("%" + q.replace("%", r"\%").replace("_", r"\_") + "%"))
    if (c := decode_cursor(cursor)) is not None:
        ts, did = c
        stmt = stmt.where(or_(Document.created_at < ts, and_(Document.created_at == ts, Document.id < did)))
    rows = (await db.execute(stmt.order_by(Document.created_at.desc(), Document.id.desc()).limit(limit + 1))
            ).scalars().all()
    items = list(rows[:limit])
    return Page(items=[DocumentOut.model_validate(d) for d in items],
                next_cursor=encode_cursor(items[-1].created_at, items[-1].id) if len(rows) > limit else None)


@router.get("/{document_id}", response_model=DocumentOut)
async def get_document(document_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                       db: AsyncSession = Depends(get_db)) -> Document:
    return await get_owned(db, Document, document_id, user.id, what="document")


@router.get("/{document_id}/status", response_model=DocumentStatusOut)
async def document_status(document_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                          db: AsyncSession = Depends(get_db)) -> DocumentStatusOut:
    doc = await get_owned(db, Document, document_id, user.id, what="document")
    job = (await db.execute(select(Job).where(
        Job.user_id == user.id, Job.job_type == "document_ingest",
        Job.payload["document_id"].astext == str(doc.id)
    ).order_by(Job.created_at.desc()).limit(1))).scalar_one_or_none()
    # Serverless mode only: runs the job when it's due, and notices one that was stopped partway.
    if job is not None and job.status in ("queued", "running") and (
            await inline.tick(user.id, job.id) or job.status == "running"):
        await db.refresh(doc)
        await db.refresh(job)
    return DocumentStatusOut(
        id=doc.id, status=doc.status, failure_code=doc.failure_code, failure_message=doc.failure_message,
        chunk_count=doc.chunk_count, page_count=doc.page_count, job_id=job.id if job else None,
        job_status=job.status if job else None,
        progress=100 if doc.status in ("ready", "partial") else (job.progress if job else 0),
        retryable=bool(job and job.retryable) if doc.status == "failed" else False,
    )


@router.patch("/{document_id}", response_model=DocumentOut)
async def update_document(document_id: uuid.UUID, body: DocumentUpdate,
                          user: CurrentUser = Depends(get_current_user),
                          db: AsyncSession = Depends(get_db)) -> Document:
    doc = await get_owned(db, Document, document_id, user.id, lock=True, what="document")
    data = body.model_dump(exclude_unset=True)
    if "goal_id" in data or "topic_id" in data:
        # Moving a source to another goal without naming a topic takes it off its old topic.
        data["topic_id"] = data.get("topic_id")
        data["goal_id"] = await _check_place(db, data.get("goal_id", doc.goal_id), data["topic_id"], user.id)
    if ("due_date" in data or "assignment_done" in data) and doc.kind != "assignment":
        raise ValidationFailed("Only assignments have a due date.", code="NOT_AN_ASSIGNMENT")
    for k, v in data.items():
        setattr(doc, k, v)
    await db.flush()
    await db.refresh(doc)
    return doc


@router.post("/{document_id}/retry", response_model=DocumentCreatedOut, status_code=status.HTTP_202_ACCEPTED)
async def retry_document(document_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                         db: AsyncSession = Depends(get_db)) -> DocumentCreatedOut:
    doc = await get_owned(db, Document, document_id, user.id, lock=True, what="document")
    if doc.status not in ("failed", "partial"):
        raise ConflictError("Only failed or partially processed sources can be retried.", code="NOT_RETRYABLE")
    job = await _queue_ingest(db, doc)
    if job.status == "running":
        # The job that just saved this source is still closing, so nothing would run for the retry. Raising undoes
        # the change to "queued"; otherwise the source would stay there for good.
        raise ConflictError("We're just finishing this source. Try again in a moment.", code="STILL_PROCESSING")
    return DocumentCreatedOut(document=DocumentOut.model_validate(doc), job_id=job.id)


@router.get("/{document_id}/download", response_model=DownloadOut)
async def download_document(document_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                            db: AsyncSession = Depends(get_db)) -> DownloadOut:
    doc = await get_owned(db, Document, document_id, user.id, what="document")
    if not doc.storage_path or doc.status == "awaiting_upload":
        raise ConflictError("This source has no stored file.", code="NO_FILE")
    ttl = get_settings().signed_url_ttl_seconds
    storage, bucket = get_storage(), get_settings().storage_bucket_documents
    paths = part_paths(doc.storage_path, doc.metadata_)
    if len(paths) > 1:
        urls = [await storage.signed_download_url(bucket, p, ttl) for p in paths]
        return DownloadOut(url=urls[0], expires_in=ttl, parts=urls)
    url = await storage.signed_download_url(bucket, doc.storage_path, ttl, filename=doc.filename)
    return DownloadOut(url=url, expires_in=ttl)


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(document_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                          db: AsyncSession = Depends(get_db)) -> Response:
    """Deletes the original file, all chunks/embeddings (cascade) and the document record."""
    doc = await get_owned(db, Document, document_id, user.id, lock=True, what="document")
    if doc.storage_path:
        await get_storage().delete(get_settings().storage_bucket_documents,
                                   stored_paths(doc.storage_path, doc.metadata_))
    await db.delete(doc)
    await db.flush()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ------------------------------------------------------------------------- local dev storage endpoints
local_storage_router = APIRouter(prefix="/local-storage", tags=["local storage (dev only)"],
                                 include_in_schema=False)


@local_storage_router.put("/{token}")
async def local_put(token: str, request: Request) -> dict:
    storage = get_storage()
    assert isinstance(storage, LocalStorage)
    try:
        payload = storage.verify(token)
    except StorageNotFound as exc:
        raise ValidationFailed("Upload link is invalid or expired.", code="INVALID_SIGNATURE",
                               status_code=403) from exc
    if payload.get("op") != "put":
        raise ValidationFailed("Upload link is invalid.", code="INVALID_SIGNATURE", status_code=403)
    body = await request.body()
    if len(body) > get_settings().max_upload_bytes:
        raise ValidationFailed("File too large.", code="FILE_TOO_LARGE", status_code=413)
    await storage.upload(payload["b"], payload["p"], body, request.headers.get("content-type", ""))
    return {"Key": f"{payload['b']}/{payload['p']}"}


@local_storage_router.get("/{token}")
async def local_get(token: str) -> Response:
    storage = get_storage()
    assert isinstance(storage, LocalStorage)
    try:
        payload = storage.verify(token)
        if payload.get("op") != "get":
            raise StorageNotFound("op")
        data = await storage.download(payload["b"], payload["p"])
    except StorageNotFound as exc:
        raise ValidationFailed("Download link is invalid or expired.", code="INVALID_SIGNATURE",
                               status_code=403) from exc
    headers = {}
    if payload.get("f"):
        headers["Content-Disposition"] = f'attachment; filename="{_safe_filename(payload["f"])}"'
    return Response(content=data, media_type="application/octet-stream", headers=headers)
