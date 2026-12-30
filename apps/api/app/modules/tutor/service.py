"""What the live tutor knows for one turn, and the reply as a stream of server-sent events.

The design is Chronos's (github.com/Rishicreates20/chronos-search-agent): memory is looked up in code before the model
is called, every earlier message carries its exact time, and one model call answers. StudyPilot adds what the learner is
reading and passages from their own notes."""

from __future__ import annotations

import asyncio
import json
import logging
import re
import time
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select

from app.ai.guard import fence
from app.ai.prompts import tutor as prompt
from app.ai.prompts.base import RenderedPrompt, untrusted_block
from app.ai.provider import LLMRequest, ProviderError, get_fallback_llm, get_llm
from app.ai.validators import record_call
from app.core.config import get_settings
from app.core.database import user_session
from app.core.errors import UpstreamUnavailable
from app.models import Document, Lesson, Profile, RoadmapTopic, StudyGuide
from app.modules.common import get_owned
from app.modules.history import store
from app.modules.history.service import save_answer
from app.modules.rag.service import Hit, embed_query, retrieve
from app.modules.tutor.recall import DateRange, parse_range, stamp, zone
from app.schemas.misc import AskOut, CitationOut
from app.schemas.tutor import TutorDone, TutorMessageIn
from app.services.learner_context import learner_context_lines

log = logging.getLogger("studypilot.tutor")

SCREEN_CHARS = 14_000  # the lesson or notes section on screen
PAST_ANSWER_CHARS = 2_000  # an earlier reply in this chat
RECALLED_ANSWER_CHARS = 700  # a reply recalled from another day or another chat
NOT_FROM_NOTES = "This came from the lesson and general knowledge, not from a passage in your notes."


def thread_key(topic_id: uuid.UUID | None, document_id: uuid.UUID | None) -> str:
    return f"topic:{topic_id}" if topic_id else f"doc:{document_id}" if document_id else "vault"


@dataclass(slots=True)
class Turn:
    body: TutorMessageIn
    user_id: uuid.UUID
    request: LLMRequest
    hits: list[Hit]
    embedding: list[float] | None
    title: str | None
    section: str | None


@dataclass(slots=True)
class _Screen:
    language: str
    timezone: str
    profile: str
    title: str | None = None
    section: str | None = None
    text: str = ""
    hits: list[Hit] = field(default_factory=list)


async def prepare(body: TutorMessageIn, user_id: uuid.UUID) -> Turn:
    """Everything the model needs, gathered before the reply starts so that a wrong id is still an ordinary error."""
    now = datetime.now(UTC)
    async with user_session(user_id) as db:
        screen = await _on_screen(db, body, user_id)
        embedding = await _embed(f"{screen.title}: {body.message}" if screen.title else body.message)
        tz = zone(screen.timezone)
        named = parse_range(body.message, now, tz)
        memory_task = asyncio.create_task(_recall(user_id, body, embedding, named))
        try:
            if embedding is not None:
                screen.hits = await retrieve(
                    db, user_id=user_id, query=body.message, query_vec=embedding, top_k=5,
                    document_ids=[body.document_id] if body.document_id else None)
        finally:
            memory = await memory_task

    history: list[tuple[Any, str]] = []
    for r in memory.recent if memory else []:
        history += [("user", f"[{stamp(r['created_at'], tz)}] {fence(r['question'])}"),
                    ("assistant", _cut(_answer_text(r), PAST_ANSWER_CHARS))]
    parts = [screen.profile, screen.text, _memory_block(memory, named, tz)]
    if screen.hits:
        parts.append("PASSAGES FROM THE LEARNER'S NOTES\n" + "\n\n".join(
            untrusted_block("source_excerpt", h.content, id=f"S{i}", document=h.document_title, section=h.section)
            for i, h in enumerate(screen.hits, 1)))
    if body.quote:
        parts.append("TEXT THE LEARNER SELECTED\n" + untrusted_block("selected_text", body.quote))
    context = "\n\n".join(p for p in parts if p)
    s = get_settings()
    return Turn(
        body=body, user_id=user_id, hits=screen.hits, embedding=embedding, title=screen.title, section=screen.section,
        request=LLMRequest(
            system=prompt.tutor_system(language=screen.language, now=f"{stamp(now, tz)} ({tz.key})"),
            user=(f"CONTEXT\n{context}\n\n" if context else "") + f"THE LEARNER'S MESSAGE\n{fence(body.message)}",
            model=s.ai_text_model, schema_name=f"{prompt.NAME}.{prompt.VERSION}", temperature=0.4,
            max_output_tokens=s.ai_max_output_tokens, history=history,
            context={"question": body.message, "excerpts": len(screen.hits)}),
    )


async def _on_screen(db: Any, body: TutorMessageIn, user_id: uuid.UUID) -> _Screen:
    lang, tz = (await db.execute(
        select(Profile.preferred_language, Profile.timezone).where(Profile.id == user_id))).one()
    out = _Screen(language=lang, timezone=tz, profile="\n".join(await learner_context_lines(db, user_id)))
    if body.topic_id:
        topic = await get_owned(db, RoadmapTopic, body.topic_id, user_id, what="topic")
        out.title = topic.title
        lesson = (await db.execute(
            select(Lesson.content).where(Lesson.topic_id == topic.id, Lesson.user_id == user_id,
                                         Lesson.mode == body.lesson_mode)
            .order_by(Lesson.created_at.desc()).limit(1))).scalar_one_or_none()
        out.text = f"ON SCREEN: a lesson\nTopic: {topic.title}\nObjective: {topic.objective}"
        if lesson:
            shown = {k: v for k, v in lesson.items() if k != "citations" and v}
            out.text += "\n" + untrusted_block("lesson", _cut(_dump(shown), SCREEN_CHARS))
    elif body.document_id:
        doc = await get_owned(db, Document, body.document_id, user_id, what="document")
        out.title = doc.title
        out.text = "ON SCREEN: the learner's own notes\n" + untrusted_block("document_title", doc.title)
        guide = (await db.execute(select(StudyGuide).where(
            StudyGuide.document_id == doc.id, StudyGuide.user_id == user_id))).scalar_one_or_none()
        outline = next((o for o in (guide.outline if guide else []) if o["id"] == body.section_id), None)
        if guide and outline:
            written = (guide.sections or {}).get(body.section_id)
            out.section = (written or {}).get("title") or outline["title"]
            out.text += "\n" + untrusted_block(
                "notes_section", _cut(_dump({"title": out.section, **(written or {}).get("notes", {})}), SCREEN_CHARS))
    return out


async def _embed(text: str) -> list[float] | None:
    try:
        return await embed_query(text)
    except UpstreamUnavailable:
        return None  # the tutor can still answer from what's on screen


async def _recall(user_id: uuid.UUID, body: TutorMessageIn, embedding: list[float] | None,
                  named: DateRange | None) -> store.Memory | None:
    if not store.enabled():
        return None
    try:
        return await store.recall(user_id, thread_key(body.topic_id, body.document_id), embedding=embedding,
                                  between=(named.start, named.end) if named else None)
    except store.HistoryUnavailable:
        return None


def _memory_block(memory: store.Memory | None, named: DateRange | None, tz: Any) -> str:
    if not store.enabled():
        return "EARLIER QUESTIONS\nThis app doesn't keep a record of them. If asked about them, say so."
    if memory is None:
        return "EARLIER QUESTIONS\nTheir record can't be reached right now. If asked about it, say so."
    seen = {r["id"] for r in memory.recent}
    lines = ["EARLIER QUESTIONS"]

    def show(rows: list[dict], *, answers: bool) -> list[str]:
        out = []
        for r in rows:
            about = r["section"] or r["topic_title"]
            out.append(f"- {stamp(r['created_at'], tz)}{f' ({about})' if about else ''}: {_cut(r['question'], 300)}")
            if answers and r["id"] not in seen:
                out.append(f"  You answered: {_cut(_answer_text(r), RECALLED_ANSWER_CHARS)}")
            seen.add(r["id"])
        return out

    if named:
        lines += [f"From {named.label} ({stamp(named.start, tz)} to {stamp(named.end, tz)}):",
                  *(show(memory.in_range, answers=True) or ["- Nothing was recorded in that time."])]
    related = [r for r in memory.related if r["id"] not in seen]
    if related:
        lines += ["Similar to this one:", *show(related, answers=True)]
    lines += ["Their latest questions anywhere in the app:",
              *(show(memory.log, answers=False) or ["- None yet. This is their first."])]
    return lines[0] + "\n" + untrusted_block("earlier_questions", "\n".join(lines[1:]))


def _answer_text(row: dict[str, Any]) -> str:
    a = row["answer"]
    uncovered = not a.get("grounded") and not a.get("citations")
    return (uncovered and a.get("general_explanation")) or a.get("answer") or ""


def _dump(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False)


def _cut(text: str, limit: int) -> str:
    return text if len(text) <= limit else text[:limit].rstrip() + "…"


class SourceMarkers:
    """Takes [S1] markers out of the stream and remembers which passages were cited. A marker can arrive in pieces, so
    text that could still become one is held back until it's settled."""

    _MARK = re.compile(r" ?\[S\d+(?:, ?S?\d+)*\]")
    _PARTIAL = re.compile(r" ?(?:\[(?:S[\dS, ]*)?)?$")

    def __init__(self, count: int) -> None:
        self._count = count
        self._held = ""
        self.used: list[int] = []

    def feed(self, text: str) -> str:
        text = self._MARK.sub(self._take, self._held + text)
        cut = self._PARTIAL.search(text)
        at = cut.start() if cut else len(text)
        self._held = text[at:]
        return text[:at]

    def flush(self) -> str:
        rest, self._held = self._held, ""
        return rest

    def _take(self, m: re.Match[str]) -> str:
        for n in map(int, re.findall(r"\d+", m[0])):
            if 1 <= n <= self._count and n not in self.used:  # never surface a source the model invented
                self.used.append(n)
        return ""


def event(name: str, data: dict[str, Any]) -> str:
    return f"event: {name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


async def _pieces(turn: Turn) -> AsyncIterator[str]:
    """The model's text. A provider that fails before its first word hands over to the fallback; after that the learner
    has already read part of a reply, so the failure is theirs to retry."""
    candidates = [(get_llm(), turn.request.model)]
    if fb := get_fallback_llm():
        candidates.append(fb)
    rendered = RenderedPrompt(prompt.NAME, prompt.VERSION, turn.request.system, "", turn.request.schema_name)
    failure = ProviderError("No provider answered.", retryable=True)
    for provider, model in candidates:
        turn.request.model = model
        for attempt in range(2):
            started, begun = time.perf_counter(), False
            error: ProviderError | None = None
            try:
                async for piece in provider.stream_text(turn.request):
                    begun = True
                    yield piece
                if not begun:
                    error = ProviderError("Empty response.", retryable=False, code="EMPTY_RESPONSE")
            except ProviderError as exc:
                error = exc
            await record_call(turn.user_id, rendered, provider.name, model, None, None,
                                    int((time.perf_counter() - started) * 1000), error is None, attempt,
                                    error.code if error else None)
            if error is None:
                return
            if begun:
                raise error
            failure = error
            if not error.retryable or error.timed_out:
                break
            await asyncio.sleep(0.5)
    raise failure


_saving: set[asyncio.Task] = set()  # keeps a save alive after the learner closes the chat


async def reply(turn: Turn) -> AsyncIterator[str]:
    """`token` events, then `done` (or `error`)."""
    markers = SourceMarkers(len(turn.hits))
    answer = ""
    settled = False  # finished or failed, rather than stopped by the learner

    def save(citations: list[CitationOut]) -> asyncio.Task[uuid.UUID | None]:
        nonlocal settled
        settled = True
        task = asyncio.create_task(_save(turn, answer, citations))
        _saving.add(task)
        task.add_done_callback(_saving.discard)
        return task

    try:
        async for piece in _pieces(turn):
            if text := markers.feed(piece):
                answer += text
                yield event("token", {"text": text})
        if text := markers.flush():
            answer += text
            yield event("token", {"text": text})
        citations = _citations(turn, markers)
        history_id = await asyncio.shield(save(citations))  # finishes even if they leave now
        yield event("done", TutorDone(history_id=history_id, citations=citations).model_dump(mode="json"))
    except ProviderError as exc:
        settled = True
        log.warning("tutor reply failed: %s", exc.code)
        yield event("error", {
            "code": "TUTOR_INTERRUPTED" if answer else "TUTOR_UNAVAILABLE", "retryable": True,
            "message": "The reply stopped partway. Send your question again." if answer
            else "The tutor can't answer right now. Try again in a moment."})
    finally:
        # Stopped, or the tab closed: keep what they read, so the tutor remembers it. This request is being cancelled,
        # so the save runs on its own.
        if not settled and answer.strip():
            save(_citations(turn, markers))


def _citations(turn: Turn, markers: SourceMarkers) -> list[CitationOut]:
    return [CitationOut(
        document_id=h.document_id, document_title=h.document_title, chunk_id=h.chunk_id, page_number=h.page_number,
        page_unit=h.page_unit, section=h.section, snippet=h.content[:280], url=h.deep_link,
    ) for h in (turn.hits[n - 1] for n in markers.used)]


async def _save(turn: Turn, answer: str, citations: list[CitationOut]) -> uuid.UUID | None:
    body = turn.body
    out = AskOut(answer=answer.strip(), grounded=bool(citations), citations=citations, general_explanation=None,
                 coverage_note=None if citations else NOT_FROM_NOTES, follow_up_questions=[],
                 documents_searched=sorted({h.document_id for h in turn.hits}, key=str))
    try:
        async with user_session(turn.user_id) as db:
            return await save_answer(
                db, turn.user_id, question=body.message, embedding=turn.embedding, topic_id=body.topic_id,
                topic_title=turn.title, section=turn.section, thread_key=thread_key(body.topic_id, body.document_id),
                answer={**out.model_dump(mode="json", exclude={"history_id"}), "quote": body.quote})
    except Exception as exc:  # noqa: BLE001 - the learner already has the reply
        log.warning("tutor turn not saved: %s", type(exc).__name__)
        return None
