"""Background job handlers: document ingestion (extract → OCR → chunk → embed → index), roadmap generation,
export rendering and storage cleanup. Handlers re-check ownership and write user data through a user-scoped
(RLS) session; job bookkeeping uses the privileged connection."""

from __future__ import annotations

import asyncio
import json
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
from app.modules.common import enqueue_job, notify
from app.services.chunking import Page, chunk_pages
from app.services.doc_files import batch_names, download_original, ocr_path
from app.services.extraction import (
    NO_PDF_TEXT,
    TRANSCRIPT_REFUSED,
    Extracted,
    ExtractionError,
    check_ocr_allowed,
    clean_text,
    extract_file,
    extract_url,
    extract_youtube,
    ocr_pages,
    pages_to_ocr,
    sniff_matches,
    split_pdf,
    youtube_video_id,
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
    from app.modules.resources.providers import parse_iso_duration

    sn = items[0].get("snippet", {})
    return {"title": sn.get("title"), "channel_title": sn.get("channelTitle"),
            "duration_seconds": parse_iso_duration(items[0].get("contentDetails", {}).get("duration")),
            "language": sn.get("defaultAudioLanguage")}


async def document_ingest(job: Job) -> dict[str, Any]:
    if "ocr_batch" in job.payload:
        return await _ocr_batch(job)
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
                if ytm.get("title") and youtube_video_id(title) == vid:  # still the link: no title found when saved
                    updates["title"] = ytm["title"][:300]
            extracted = await extract_youtube(vid, language)
        elif source_type == "url":
            extracted = await extract_url(url, settings.url_fetch_max_bytes)
            if extracted.metadata.get("page_title") and title == (meta.get("host") or "Link"):
                updates["title"] = extracted.metadata["page_title"][:300]
        else:
            try:
                data = await download_original(storage_path, meta)
            except StorageNotFound as exc:
                raise ExtractionError("UPLOAD_NOT_FOUND", "We didn't receive the file. Upload it again.") from exc
            if not sniff_matches(source_type, data[:4096]):
                raise ExtractionError("FILE_SIGNATURE_MISMATCH", "The file's contents don't match its type.")
            updates["size_bytes"] = len(data)
            extracted = await extract_file(source_type, data, mime or "")
            ocr_pages = pages_to_ocr(extracted) if source_type == "pdf" else []
            if ocr_pages and settings.scanned_pdf_ocr_enabled:
                check_ocr_allowed(len(ocr_pages))
                return await _start_ocr(job, doc_id, storage_path, meta, data, extracted, ocr_pages, updates)
            if ocr_pages and not extracted.pages:
                raise ExtractionError("NO_TEXT_FOUND", NO_PDF_TEXT)
    except ExtractionError as exc:
        last_try = job.attempts >= job.max_attempts
        if exc.code in ("TRANSCRIPT_UNAVAILABLE", "TRANSCRIPT_BLOCKED") or (
                exc.code == "TRANSCRIPT_FETCH_FAILED" and last_try):
            # The video is still a useful saved link; it just can't be searched.
            message = TRANSCRIPT_REFUSED if exc.code == "TRANSCRIPT_FETCH_FAILED" else exc.message
            await _mark_document(job.user_id, doc_id, status="partial", failure_code=exc.code,
                                 failure_message=message, metadata_=meta, chunk_count=0, **updates)
            return {"document_id": str(doc_id), "chunks": 0, "status": "partial"}
        raise JobFailure(exc.code, exc.message, retryable=exc.retryable) from exc
    except AppError as exc:  # e.g. UnsafeURL / URL fetch errors
        raise JobFailure(exc.code, exc.message, retryable=exc.retryable) from exc

    return await _index(job, doc_id, extracted, meta, updates, title)


async def _index(job: Job, doc_id: uuid.UUID, extracted: Extracted, meta: dict[str, Any], updates: dict[str, Any],
                 title: str) -> dict[str, Any]:
    """Scan, chunk, embed and store a source's text, then mark it ready."""
    settings = get_settings()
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


# ------------------------------------------------------------------------------------- scanned PDFs, in batches
async def _start_ocr(job: Job, doc_id: uuid.UUID, storage_path: str, meta: dict[str, Any], data: bytes,
                     extracted: Extracted, ocr_pages: list[int], updates: dict[str, Any]) -> dict[str, Any]:
    """Cut the scanned pages into small PDFs and queue one job per batch. Each batch runs in its own request
    (on Vercel, inside a status poll), so a 300-page scan never has to fit in one function call."""
    settings = get_settings()
    storage, bucket = get_storage(), settings.storage_bucket_documents
    await set_progress(job.id, 8, "splitting scanned pages")
    batches = await asyncio.to_thread(split_pdf, data, ocr_pages, settings.ocr_batch_pages,
                                      settings.ocr_batch_max_bytes)
    for i, (_, blob) in enumerate(batches):
        await storage.upload(bucket, ocr_path(storage_path, batch_names(i)[0]), blob, "application/pdf")
    manifest = {"page_count": extracted.page_count, "batches": [nums for nums, _ in batches], "updates": updates,
                "text_pages": [[p.number, p.text] for p in extracted.pages]}
    await storage.upload(bucket, ocr_path(storage_path, "manifest.json"), json.dumps(manifest).encode(),
                         "application/json")
    meta["ocr"] = {"batches": len(batches), "done": 0, "pages": len(ocr_pages)}
    await _mark_document(job.user_id, doc_id, metadata_=meta, **updates)
    await _queue_ocr_batch(job.user_id, doc_id, 0, len(batches))
    return {"document_id": str(doc_id), "status": "reading_scans", "batches": len(batches)}


def _ocr_progress(done: int, total: int) -> int:
    return 10 + int(75 * done / max(total, 1))


async def _queue_ocr_batch(user_id: uuid.UUID, doc_id: uuid.UUID, i: int, total: int) -> None:
    async with service_session() as s:
        nxt = await enqueue_job(s, user_id=user_id, job_type="document_ingest",
                                payload={"document_id": str(doc_id), "ocr_batch": i},
                                dedupe_key=f"ocr:{doc_id}:{i}", max_attempts=4)
        nxt.progress, nxt.stage = _ocr_progress(i, total), f"reading scanned pages ({i + 1} of {total})"


async def _ocr_batch(job: Job) -> dict[str, Any]:
    settings = get_settings()
    storage, bucket = get_storage(), settings.storage_bucket_documents
    doc_id, i = uuid.UUID(job.payload["document_id"]), int(job.payload["ocr_batch"])
    async with user_session(job.user_id) as s:
        doc = (await s.execute(select(Document).where(Document.id == doc_id, Document.user_id == job.user_id))
               ).scalar_one_or_none()
        if doc is None or not doc.storage_path:
            return {"skipped": "document deleted"}
        storage_path, meta, title = doc.storage_path, dict(doc.metadata_ or {}), doc.title
    total = int((meta.get("ocr") or {}).get("batches") or 0)
    if i >= total:
        return {"skipped": "stale batch"}
    await _mark_document(job.user_id, doc_id, status="processing")
    await set_progress(job.id, _ocr_progress(i, total), f"reading scanned pages ({i + 1} of {total})")
    pdf_name, json_name = batch_names(i)
    try:
        manifest = json.loads(await storage.download(bucket, ocr_path(storage_path, "manifest.json")))
        numbers = manifest["batches"][i]
        try:  # pages read on an earlier attempt aren't paid for twice
            done = {int(n): t for n, t in json.loads(await storage.download(bucket, ocr_path(storage_path, json_name)))}
        except StorageNotFound:
            done = {}
        if any(n not in done for n in numbers):
            blob = await storage.download(bucket, ocr_path(storage_path, pdf_name))
            done, errors = await ocr_pages(blob, numbers, done, settings.ocr_concurrency)
            await storage.upload(bucket, ocr_path(storage_path, json_name),
                                 json.dumps(sorted(done.items())).encode(), "application/json")
            if errors:
                log.warning("ocr batch %s of %s: %d of %d pages failed: %s", i + 1, doc_id, len(errors), len(numbers),
                            errors[0])
                retryable = any(getattr(e, "retryable", False) for e in errors)
                raise JobFailure("OCR_FAILED", "We couldn't read some scanned pages. Tap Try again.",
                                 retryable=retryable)
    except StorageNotFound as exc:
        raise JobFailure("UPLOAD_NOT_FOUND", "We lost track of this file. Tap Try again.", retryable=False) from exc

    meta["ocr"] = {**meta["ocr"], "done": i + 1}
    await _mark_document(job.user_id, doc_id, metadata_=meta)
    if i + 1 < total:
        await _queue_ocr_batch(job.user_id, doc_id, i + 1, total)
        return {"document_id": str(doc_id), "batch": i + 1, "of": total}

    # Last batch: put every page back in order and index the whole document.
    pages = [Page(n, t) for n, t in manifest["text_pages"]]
    for b in range(total):
        rows = json.loads(await storage.download(bucket, ocr_path(storage_path, batch_names(b)[1])))
        pages += [Page(n, t) for n, t in rows]
    pages.sort(key=lambda p: p.number or 0)
    if sum(len(p.text.strip()) for p in pages) < 20:
        raise JobFailure("NO_TEXT_FOUND", "We couldn't read any text in this scan. If it's faint or blurry, try a "
                         "clearer scan.", retryable=False)
    extracted = Extracted([p for p in pages if p.text.strip()], page_count=manifest["page_count"],
                          metadata={"scanned_pages": meta["ocr"]["pages"]})
    return await _index(job, doc_id, extracted, meta, dict(manifest.get("updates") or {}), title)


async def on_document_failure(job: Job, failure: JobFailure, final: bool) -> None:
    doc_id = uuid.UUID(job.payload["document_id"])
    async with user_session(job.user_id) as s:
        doc = (await s.execute(select(Document).where(Document.id == doc_id))).scalar_one_or_none()
        if doc is None or (failure.code == "WORKER_TIMEOUT" and doc.status in ("ready", "partial")):
            return  # deleted, or it was read and the job was stopped just before it could say so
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
        except AppError as exc:
            raise JobFailure(exc.code, exc.message, retryable=exc.retryable) from exc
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
        await s.execute(update(Export).where(Export.id == uuid.UUID(job.payload["export_id"]),
                                             Export.status != "completed")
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
