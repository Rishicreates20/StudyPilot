"""Interactive study notes for an uploaded document: sections with key points, recall-mode terms and values,
exam traps, memory hooks and practice questions, written section by section when the learner opens them."""

from __future__ import annotations

import hashlib
import random
import uuid
from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.prompts.base import untrusted_block
from app.ai.prompts.templates import STUDY_QUESTIONS_V1, STUDY_SECTION_V1
from app.ai.schemas import StudyQuestionDraft, StudyQuestionSetDraft, StudySectionDraft
from app.ai.validators import generate_structured
from app.core.errors import ConflictError, NotFoundError
from app.core.security import CurrentUser, ai_rate_limit, get_current_user, get_db
from app.models import Document, DocumentChunk, Profile, StudyGuide
from app.modules.common import get_owned
from app.modules.study_notes.outline import ChunkRef, build_outline, section_source
from app.schemas.study_notes import (
    StudyGuideOut,
    StudyMoreQuestionsIn,
    StudyNotesOut,
    StudyProgressOut,
    StudyProgressUpdate,
    StudySectionOut,
)

router = APIRouter(prefix="/documents", tags=["study notes"])
MAX_QUESTIONS_PER_SECTION = 15
LANGS = ("en", "hi", "or")


def _page_unit(doc: Document) -> str:
    return "seconds" if doc.source_type == "youtube" else "page"


async def _ready_doc(db: AsyncSession, document_id: uuid.UUID, user_id: uuid.UUID) -> Document:
    doc = await get_owned(db, Document, document_id, user_id, what="document")
    if doc.status not in ("ready", "partial") or not doc.chunk_count:
        raise ConflictError("This source is still being read. Try again when it's ready.", code="DOCUMENT_NOT_READY")
    return doc


async def _guide(db: AsyncSession, doc: Document, *, lock: bool = False) -> StudyGuide:
    """The document's study guide, created (or rebuilt after the document was re-read) on first use."""
    stmt = select(StudyGuide).where(StudyGuide.document_id == doc.id, StudyGuide.user_id == doc.user_id)
    guide = (await db.execute(stmt.with_for_update() if lock else stmt)).scalar_one_or_none()
    if guide is not None and guide.source_chunk_count == doc.chunk_count and guide.outline:
        return guide
    rows = (await db.execute(select(DocumentChunk.chunk_index, DocumentChunk.page_number, DocumentChunk.section,
                                    DocumentChunk.token_count)
                             .where(DocumentChunk.document_id == doc.id).order_by(DocumentChunk.chunk_index))).all()
    outline = build_outline([ChunkRef(r[0], r[1], r[2], r[3] or 0) for r in rows])
    if guide is None:
        await db.execute(pg_insert(StudyGuide).values(
            document_id=doc.id, user_id=doc.user_id, outline=outline, sections={}, progress={},
            source_chunk_count=doc.chunk_count).on_conflict_do_nothing())
        guide = (await db.execute(stmt.with_for_update() if lock else stmt)).scalar_one()
    else:
        guide.outline, guide.sections, guide.source_chunk_count = outline, {}, doc.chunk_count
        guide.progress = {"answers": dict((guide.progress or {}).get("answers", {})), "revised": []}
    await db.flush()
    return guide


def _outline_item(guide: StudyGuide, section_id: str) -> dict[str, Any]:
    for o in guide.outline:
        if o["id"] == section_id:
            return o
    raise NotFoundError("That section doesn't exist.")


def _section_out(o: dict[str, Any], pos: int, written: dict[str, Any] | None, unit: str) -> StudySectionOut:
    pages = unit == "page"
    return StudySectionOut(
        id=o["id"], position=pos, title=(written or {}).get("title") or o["title"],
        first_page=o.get("first_page") if pages else None, last_page=o.get("last_page") if pages else None,
        status="ready" if written else "pending",
        notes=StudyNotesOut.model_validate(written["notes"]) if written else None,
    )


def _progress(guide: StudyGuide) -> StudyProgressOut:
    p = guide.progress or {}
    return StudyProgressOut(answers={k: int(v) for k, v in (p.get("answers") or {}).items()},
                            revised=[s for s in p.get("revised") or [] if isinstance(s, str)])


def _guide_out(doc: Document, guide: StudyGuide) -> StudyGuideOut:
    unit = _page_unit(doc)
    return StudyGuideOut(
        document_id=doc.id, title=doc.title, page_unit=unit,  # type: ignore[arg-type]
        sections=[_section_out(o, i, (guide.sections or {}).get(o["id"]), unit) for i, o in enumerate(guide.outline)],
        progress=_progress(guide),
    )


def _question(section_id: str, q: StudyQuestionDraft, pages: bool) -> dict[str, Any]:
    """Store a question with a stable id and its options shuffled (models put the answer first too often)."""
    digest = hashlib.sha256(f"{section_id}|{q.prompt.casefold()}".encode()).hexdigest()
    order = list(range(4))
    random.Random(int(digest[:8], 16)).shuffle(order)  # noqa: S311 - presentation only
    return {"id": "q" + digest[:10], "level": q.level, "prompt": q.prompt, "options": [q.options[i] for i in order],
            "answer_index": order.index(q.answer_index), "explanation": q.explanation,
            "page": q.page if pages else None}


async def _source(db: AsyncSession, doc: Document, o: dict[str, Any]) -> str:
    rows = (await db.execute(select(DocumentChunk.page_number, DocumentChunk.content)
                             .where(DocumentChunk.document_id == doc.id,
                                    DocumentChunk.chunk_index >= o["chunk_from"],
                                    DocumentChunk.chunk_index <= o["chunk_to"])
                             .order_by(DocumentChunk.chunk_index))).all()
    return section_source([(r[0], r[1]) for r in rows], mark_pages=_page_unit(doc) == "page")


async def _language(db: AsyncSession, doc: Document, user_id: uuid.UUID) -> str:
    if doc.language in LANGS:
        return doc.language  # type: ignore[return-value]
    lang = (await db.execute(select(Profile.preferred_language).where(Profile.id == user_id))).scalar_one_or_none()
    return lang if lang in LANGS else "en"


@router.get("/{document_id}/study", response_model=StudyGuideOut)
async def get_study_guide(document_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                          db: AsyncSession = Depends(get_db)) -> StudyGuideOut:
    """The document split into sections, with the notes written so far and the learner's progress. Opening it
    costs no AI: each section is written by POST .../study/sections/{section_id}."""
    doc = await _ready_doc(db, document_id, user.id)
    return _guide_out(doc, await _guide(db, doc))


@router.post("/{document_id}/study/sections/{section_id}", response_model=StudySectionOut,
             dependencies=[Depends(ai_rate_limit)])
async def write_section(document_id: uuid.UUID, section_id: str,
                        rewrite: bool = Query(False, description="Write the notes again even if they exist"),
                        user: CurrentUser = Depends(get_current_user),
                        db: AsyncSession = Depends(get_db)) -> StudySectionOut:
    """Write one section's interactive notes (one AI call), or return them if they're already written."""
    doc = await _ready_doc(db, document_id, user.id)
    guide = await _guide(db, doc)
    o = _outline_item(guide, section_id)
    pos = guide.outline.index(o)
    unit = _page_unit(doc)
    existing = (guide.sections or {}).get(section_id)
    if existing and not rewrite:
        return _section_out(o, pos, existing, unit)

    from app.schemas.profile import format_learner_context

    profile = (await db.execute(select(Profile).where(Profile.id == user.id))).scalar_one_or_none()
    ctx = [f"Document: {doc.title}", f"Section {pos + 1} of {len(guide.outline)}"
           + (f", working title: {o['title']}" if not o.get("auto_title") else f" (heading: {o['title']})"),
           *(format_learner_context(profile.preferences) if profile else []),
           untrusted_block("study_material", await _source(db, doc, o))]
    gen = await generate_structured(
        STUDY_SECTION_V1.render(context="\n".join(ctx), language=await _language(db, doc, user.id)),
        StudySectionDraft, user_id=user.id, temperature=0.3, context={"section_title": o["title"]},
    )
    d = gen.data
    pages = unit == "page"
    notes = {
        "summary": d.summary,
        "key_points": [{**p.model_dump(), "page": p.page if pages else None} for p in d.key_points],
        "terms": [{**t.model_dump(), "page": t.page if pages else None} for t in d.terms],
        "values": [{**v.model_dump(), "page": v.page if pages else None} for v in d.values],
        "steps": [s.model_dump() for s in d.steps],
        "traps": list(d.traps),
        "memory_hooks": [h.model_dump() for h in d.memory_hooks],
        "questions": [],
    }
    seen: set[str] = set()
    for q in sorted(d.questions, key=lambda x: x.level):
        item = _question(section_id, q, pages)
        if item["id"] not in seen:
            seen.add(item["id"])
            notes["questions"].append(item)
    written = {"title": d.title, "notes": notes, "model": gen.metadata.get("model")}

    guide = await _guide(db, doc, lock=True)  # re-read under lock: another section may have been written meanwhile
    guide.sections = {**(guide.sections or {}), section_id: written}
    await db.flush()
    return _section_out(o, pos, written, unit)


@router.post("/{document_id}/study/sections/{section_id}/questions", response_model=StudySectionOut,
             dependencies=[Depends(ai_rate_limit)])
async def more_questions(document_id: uuid.UUID, section_id: str, body: StudyMoreQuestionsIn | None = None,
                         user: CurrentUser = Depends(get_current_user),
                         db: AsyncSession = Depends(get_db)) -> StudySectionOut:
    """Add practice questions to a written section (one at each level, then mixed), up to 15 a section."""
    count = (body or StudyMoreQuestionsIn()).count
    doc = await _ready_doc(db, document_id, user.id)
    guide = await _guide(db, doc)
    o = _outline_item(guide, section_id)
    written = (guide.sections or {}).get(section_id)
    if not written:
        raise ConflictError("Open this section first, then add questions.", code="SECTION_NOT_WRITTEN")
    have = written["notes"]["questions"]
    room = MAX_QUESTIONS_PER_SECTION - len(have)
    if room <= 0:
        raise ConflictError("This section already has the most practice questions it can hold.",
                            code="QUESTION_LIMIT")
    count = min(count, room)
    ctx = [f"Document: {doc.title}", f"Section: {written.get('title') or o['title']}",
           f"Number of questions: {count}, levels mixed (1, 2 and 3)",
           "Existing questions (do not repeat):\n- " + "\n- ".join(q["prompt"][:200] for q in have),
           untrusted_block("study_material", await _source(db, doc, o))]
    gen = await generate_structured(
        STUDY_QUESTIONS_V1.render(context="\n".join(ctx), language=await _language(db, doc, user.id)),
        StudyQuestionSetDraft, user_id=user.id, temperature=0.6,
        context={"section_title": o["title"], "count": count, "start": len(have)},
    )
    unit = _page_unit(doc)
    guide = await _guide(db, doc, lock=True)
    written = dict(guide.sections[section_id])
    notes = dict(written["notes"])
    ids = {q["id"] for q in notes["questions"]}
    added = [q for q in (_question(section_id, d, unit == "page") for d in gen.data.questions[:count])
             if q["id"] not in ids and not ids.add(q["id"])]  # type: ignore[func-returns-value]
    if not added:
        raise ConflictError("No new questions came back. Try again.", code="NO_NEW_QUESTIONS")
    notes["questions"] = notes["questions"] + added
    written["notes"] = notes
    guide.sections = {**guide.sections, section_id: written}
    await db.flush()
    return _section_out(o, guide.outline.index(o), written, unit)


@router.patch("/{document_id}/study/progress", response_model=StudyProgressOut)
async def update_progress(document_id: uuid.UUID, body: StudyProgressUpdate,
                          user: CurrentUser = Depends(get_current_user),
                          db: AsyncSession = Depends(get_db)) -> StudyProgressOut:
    """Record a practice answer and/or mark a section revised. Answers sync across the learner's devices."""
    doc = await _ready_doc(db, document_id, user.id)
    guide = await _guide(db, doc, lock=True)
    p = dict(guide.progress or {})
    if body.answer:
        p["answers"] = {**(p.get("answers") or {}), body.answer.question_id: body.answer.choice}
    if body.revised:
        _outline_item(guide, body.revised.section_id)
        revised = [s for s in p.get("revised") or [] if s != body.revised.section_id]
        if body.revised.done:
            revised.append(body.revised.section_id)
        p["revised"] = revised
    guide.progress = p
    await db.flush()
    return _progress(guide)
