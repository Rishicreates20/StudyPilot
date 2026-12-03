"""Background job handlers: document ingestion (extract → OCR → chunk → embed → index), roadmap generation,
export rendering and storage cleanup. Handlers re-check ownership and write user data through a user-scoped
(RLS) session; job bookkeeping uses the privileged connection."""

from __future__ import annotations

import logging
import uuid
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Any

import httpx
from sqlalchemy import delete, select, update

from app.ai import guard
from app.ai.provider import ProviderError, get_embedder
from app.core.config import get_settings
from app.core.database import service_session, user_session
from app.core.errors import AIGenerationError, AppError, NotConfigured
from app.models import Document, DocumentChunk, Export, Job
from app.modules.common import notify
from app.services.chunking import Page, chunk_pages
from app.services.extraction import (
    Extracted,
    ExtractionError,
    clean_text,
    extract_file,
    extract_url,
    extract_youtube,
    sniff_matches,
)
from app.services.storage import StorageNotFound, get_storage
from app.workers.exports import ExportInputError, build

log = logging.getLogger("studypilot.worker")


class JobFailure(Exception):
    def __init__(self, code: str, message: str, *, retryable: bool) -> None:
        super().__init__(message)
        self.code, self.message, self.retryable = code, message, retryable


async def set_progress(job_id: uuid.UUID, progress: int, stage: str) -> None:
    async with service_session() as s:
        await s.execute(update(Job).where(Job.id == job_id).values(progress=progress, stage=stage))


# ---------------------------------------------------------------------------------------------- documents
async def _mark_document(user_id: uuid.UUID, doc_id: uuid.UUID, **values: Any) -> None:
    async with user_session(user_id) as s:
        await s.execute(update(Document).where(Document.id == doc_id, Document.user_id == user_id).values(**values))


async def _youtube_metadata(video_id: str) -> dict[str, Any]:
    key = get_settings().youtube_api_key.get_secret_value()
    if not key:
        return {}
    try:
        async with httpx.AsyncClient(timeout=10) as c:
            r = await c.get("https://www.googleapis.com/youtube/v3/videos",
                            params={"part": "snippet,contentDetails", "id": video_id, "key": key})
            r.raise_for_status()
            items = r.json().get("items", [])
    except httpx.HTTPError:
        return {}
    if not items:
        return {}
    from app.modules.resources.router import parse_iso_duration

    sn = items[0].get("snippet", {})
    return {"title": sn.get("title"), "channel_title": sn.get("channelTitle"),
            "duration_seconds": parse_iso_duration(items[0].get("contentDetails", {}).get("duration")),
            "language": sn.get("defaultAudioLanguage")}


async def document_ingest(job: Job) -> dict[str, Any]:
    settings = get_settings()
    doc_id = uuid.UUID(job.payload["document_id"])
    async with user_session(job.user_id) as s:
        doc = (await s.execute(select(Document).where(Document.id == doc_id, Document.user_id == job.user_id))
               ).scalar_one_or_none()
        if doc is None:
            return {"skipped": "document deleted"}
        source_type, storage_path, mime = doc.source_type, doc.storage_path, doc.mime_type
        url, language, meta, title = doc.external_url, doc.language, dict(doc.metadata_ or {}), doc.title
    await _mark_document(job.user_id, doc_id, status="processing", failure_code=None, failure_message=None)
    await set_progress(job.id, 5, "extracting")

    updates: dict[str, Any] = {}
    try:
        if source_type == "youtube":
            vid = meta.get("video_id")
            ytm = await _youtube_metadata(vid)
            if ytm:
                meta.update({k: v for k, v in ytm.items() if v})
                if title == "YouTube video" and ytm.get("title"):
                    updates["title"] = ytm["title"][:300]
            extracted = await extract_youtube(vid, language)
        elif source_type == "url":
            extracted = await extract_url(url, settings.url_fetch_max_bytes)
            if extracted.metadata.get("page_title") and title == (meta.get("host") or "Link"):
                updates["title"] = extracted.metadata["page_title"][:300]
        else:
            try:
                data = await get_storage().download(settings.storage_bucket_documents, storage_path)
            except StorageNotFound as exc:
                raise ExtractionError("UPLOAD_NOT_FOUND", "We didn't receive the file. Upload it again.") from exc
            if not sniff_matches(source_type, data[:4096]):
                raise ExtractionError("FILE_SIGNATURE_MISMATCH", "The file's contents don't match its type.")
            updates["size_bytes"] = len(data)
            extracted = await extract_file(source_type, data, mime or "")
    except ExtractionError as exc:
        if exc.code == "TRANSCRIPT_UNAVAILABLE":
            # The video is still a useful saved link; it just can't be searched.
            await _mark_document(job.user_id, doc_id, status="partial", failure_code=exc.code,
                                 failure_message=exc.message, metadata_=meta, chunk_count=0, **updates)
            return {"document_id": str(doc_id), "chunks": 0, "status": "partial"}
        raise JobFailure(exc.code, exc.message, retryable=exc.retryable) from exc
    except AppError as exc:  # e.g. UnsafeURL / URL fetch errors
        raise JobFailure(exc.code, exc.message, retryable=exc.retryable) from exc

    extracted.pages = [Page(p.number, clean_text(p.text)) for p in extracted.pages]
    full_text = "\n".join(p.text for p in extracted.pages)
    match = guard.scan(full_text)
    if match:
        async with service_session() as s:
            await guard.record(s, user_id=job.user_id, source="document", source_id=doc_id, match=match)
        if guard.is_blocking():
            raise JobFailure("PROMPT_INJECTION_DETECTED",
                             "This material contains text that tries to give instructions to the AI, so we "
                             "didn't index it. Remove that part and upload it again.", retryable=False)

    await set_progress(job.id, 35, "chunking")
    chunks = chunk_pages(extracted.pages, settings.chunk_max_tokens, settings.chunk_overlap_tokens)
    if not chunks:
        raise JobFailure("NO_TEXT_FOUND", "We couldn't find any text to study from.", retryable=False)

    await set_progress(job.id, 45, "embedding")
    embedder = get_embedder()
    vectors: list[list[float]] = []
    batch = 64
    try:
        for i in range(0, len(chunks), batch):
            vectors += await embedder.embed([c.content for c in chunks[i: i + batch]], "document")
            await set_progress(job.id, 45 + int(45 * min(1.0, (i + batch) / len(chunks))), "embedding")
    except ProviderError as exc:
        raise JobFailure("EMBEDDING_FAILED", "We couldn't index this material right now.",
                         retryable=exc.retryable) from exc
    except NotConfigured as exc:
        raise JobFailure("AI_NOT_CONFIGURED", "Document indexing isn't configured on the server.",
                         retryable=False) from exc

    await set_progress(job.id, 92, "indexing")
    status = "partial" if extracted.partial else "ready"
    async with user_session(job.user_id) as s:
        # Idempotent: a retry replaces any chunks from an earlier partial run.
        await s.execute(delete(DocumentChunk).where(DocumentChunk.document_id == doc_id))
        s.add_all([DocumentChunk(
            document_id=doc_id, user_id=job.user_id, chunk_index=c.index, page_number=c.page_number,
            section=c.section, char_start=c.char_start, char_end=c.char_end, content=c.content,
            token_count=c.token_count, embedding=v, embedding_model=f"{embedder.name}:{embedder.model}",
        ) for c, v in zip(chunks, vectors, strict=True)])
        meta.update(extracted.metadata)
        await s.execute(update(Document).where(Document.id == doc_id).values(
            status=status, chunk_count=len(chunks), page_count=extracted.page_count, metadata_=meta,
            failure_code="PARTIAL_EXTRACTION" if extracted.partial else None,
            failure_message="Some pages had no readable text." if extracted.partial else None, **updates))
        await notify(s, job.user_id, "document_ready", "Your source is ready",
                     f"“{updates.get('title', title)}” is ready to study from.", {"document_id": str(doc_id)})
    return {"document_id": str(doc_id), "chunks": len(chunks), "status": status}


async def on_document_failure(job: Job, failure: JobFailure, final: bool) -> None:
    doc_id = uuid.UUID(job.payload["document_id"])
    async with user_session(job.user_id) as s:
        doc = (await s.execute(select(Document).where(Document.id == doc_id))).scalar_one_or_none()
        if doc is None:
            return
        doc.status = "failed" if final else "queued"
        doc.failure_code, doc.failure_message = failure.code, failure.message
        if final:
            await notify(s, job.user_id, "document_failed", "We couldn't read a source", failure.message,
                         {"document_id": str(doc_id), "code": failure.code})


# ---------------------------------------------------------------------------------------------- roadmaps
async def roadmap_generate(job: Job) -> dict[str, Any]:
    from app.modules.roadmaps.service import generate_for_goal

    await set_progress(job.id, 10, "generating")
    p = job.payload
    try:
        async with user_session(job.user_id) as s:
            rm = await generate_for_goal(s, user_id=job.user_id, goal_id=uuid.UUID(p["goal_id"]),
                                         instructions=p.get("instructions"),
                                         document_ids=[uuid.UUID(d) for d in p.get("document_ids", [])])
            await notify(s, job.user_id, "roadmap_ready", "Your roadmap is ready",
                         f"“{rm.title}” is ready to review.", {"roadmap_id": str(rm.id), "goal_id": p["goal_id"]})
            return {"roadmap_id": str(rm.id), "goal_id": p["goal_id"], "version": rm.version}
    except AIGenerationError as exc:
        raise JobFailure("ROADMAP_GENERATION_FAILED", "We couldn't generate the roadmap. Try again.",
                         retryable=exc.retryable) from exc
    except AppError as exc:
        raise JobFailure(exc.code, exc.message, retryable=exc.retryable) from exc


# ---------------------------------------------------------------------------------------------- exports
async def export_generate(job: Job) -> dict[str, Any]:
    settings = get_settings()
    export_id = uuid.UUID(job.payload["export_id"])
    async with user_session(job.user_id) as s:
        export = (await s.execute(select(Export).where(Export.id == export_id, Export.user_id == job.user_id))
                  ).scalar_one_or_none()
        if export is None:
            return {"skipped": "export deleted"}
        export.status = "rendering"
    await set_progress(job.id, 20, "rendering")
    async with user_session(job.user_id) as s:
        export = (await s.execute(select(Export).where(Export.id == export_id))).scalar_one()
        try:
            data, filename, ctype = await build(s, export)
        except ExportInputError as exc:
            raise JobFailure("EXPORT_INPUT_INVALID", str(exc), retryable=False) from exc
    await set_progress(job.id, 70, "uploading")
    path = f"{job.user_id}/{export_id}/{filename}"
    await get_storage().upload(settings.storage_bucket_exports, path, data, ctype)
    async with user_session(job.user_id) as s:
        await s.execute(update(Export).where(Export.id == export_id).values(
            status="completed", storage_path=path, filename=filename, size_bytes=len(data),
            completed_at=datetime.now(UTC), error_code=None))
        await notify(s, job.user_id, "export_ready", "Your export is ready", filename, {"export_id": str(export_id)})
    return {"export_id": str(export_id), "filename": filename, "size_bytes": len(data)}


async def on_export_failure(job: Job, failure: JobFailure, final: bool) -> None:
    if not final:
        return
    async with user_session(job.user_id) as s:
        await s.execute(update(Export).where(Export.id == uuid.UUID(job.payload["export_id"]))
                        .values(status="failed", error_code=failure.code))


async def storage_cleanup(job: Job) -> dict[str, Any]:
    settings = get_settings()
    storage = get_storage()
    docs, exports = job.payload.get("documents", []), job.payload.get("exports", [])
    prefix = f"{job.user_id}/"
    if any(not p.startswith(prefix) for p in [*docs, *exports]):
        raise JobFailure("FORBIDDEN_PATH", "Cleanup paths must belong to the job owner.", retryable=False)
    await storage.delete(settings.storage_bucket_documents, docs)
    await storage.delete(settings.storage_bucket_exports, exports)
    return {"deleted": len(docs) + len(exports)}


Handler = Callable[[Job], Awaitable[dict[str, Any]]]
FailureHook = Callable[[Job, JobFailure, bool], Awaitable[None]]

HANDLERS: dict[str, tuple[Handler, FailureHook | None]] = {
    "document_ingest": (document_ingest, on_document_failure),
    "roadmap_generate": (roadmap_generate, None),
    "export_generate": (export_generate, on_export_failure),
    "storage_cleanup": (storage_cleanup, None),
}
_ = Extracted  # re-exported for type checkers
