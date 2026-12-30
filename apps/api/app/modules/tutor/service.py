"""What the live tutor knows for one turn, and the reply as a stream of server-sent events.

The design is Chronos's (github.com/Rishicreates20/chronos-search-agent): memory is looked up in code before the model
is called, every earlier message carries its exact time, and one model call answers. StudyPilot adds what the learner is
reading, passages from their own notes and, when the learner allows it, one round of web searches."""

from __future__ import annotations

import asyncio
import json
import logging
import re
import time
import uuid
from collections.abc import AsyncIterator, Callable
from contextlib import aclosing
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select

from app.ai.guard import fence
from app.ai.prompts import tutor as prompt
from app.ai.prompts.base import RenderedPrompt, untrusted_block
from app.ai.provider import LLMRequest, ProviderError, get_fallback_llm, get_llm
from app.ai.validators import record_call
from app.core import quotas
from app.core.config import get_settings
from app.core.database import user_session
from app.core.errors import UpstreamUnavailable
from app.models import Document, Lesson, Profile, RoadmapTopic, StudyGuide
from app.modules.common import get_owned
from app.modules.history import store
from app.modules.history.service import save_answer
from app.modules.rag.service import Hit, embed_query, retrieve, site, web_context
from app.modules.tutor.recall import DateRange, parse_range, stamp
from app.schemas.misc import AskOut, CitationOut, WebSourceOut, WebStatus
from app.schemas.tutor import TutorDone, TutorMessageIn
from app.services import temporal, web_search
from app.services.learner_context import learner_context_lines
from app.services.web_search import WebResult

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
    system: Callable[[str], str]  # the system prompt for a web state, a key of prompt.WEB
    web_status: WebStatus = "off"
    must_search: str = ""  # they told the tutor to search: what to look up if the model doesn't ask for a search
    web_results: list[WebResult] = field(default_factory=list)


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
        tz = temporal.zone(body.timezone, screen.timezone)  # the device may be travelling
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
    asked = web_search.asked_for(body.message)  # "search the web: ..." is permission too, with the switch off
    allowed = body.web or asked is not None
    offer_web = allowed and web_search.enabled()
    web = ("offer" if asked is None else "asked") if offer_web else "off" if web_search.enabled() else "none"

    def system(web: str) -> str:
        return prompt.tutor_system(language=screen.language, now=f"{stamp(now, tz)} ({tz.key})", web=web)

    return Turn(
        body=body, user_id=user_id, hits=screen.hits, embedding=embedding, title=screen.title, section=screen.section,
        system=system, web_status="not_needed" if offer_web else "unavailable" if allowed else "off",
        must_search=(asked or "") if offer_web else "",
        request=LLMRequest(
            system=system(web),
            user=(f"CONTEXT\n{context}\n\n" if context else "") + f"THE LEARNER'S MESSAGE\n{fence(body.message)}",
            model=s.ai_text_model, schema_name=f"{prompt.NAME}.{prompt.VERSION}", temperature=0.4,
            max_output_tokens=s.ai_max_output_tokens, history=history,
            context={"question": body.message, "excerpts": len(screen.hits), "web": web}),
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
        return await store.tutor_memory(user_id, thread_key(body.topic_id, body.document_id), embedding=embedding,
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


_WEB_NUMBERS = re.compile(r" ?\[\d+(?:, \d+)*\]")


def _answer_text(row: dict[str, Any]) -> str:
    a = row["answer"]
    uncovered = not (a.get("grounded") or a.get("citations") or a.get("web_sources") or a.get("past_questions"))
    text = (uncovered and a.get("general_explanation")) or a.get("answer") or ""
    # The numbers point at links that aren't in this conversation, and the model would copy them.
    return _WEB_NUMBERS.sub("", text) if a.get("web_sources") else text


def _dump(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False)


def _cut(text: str, limit: int) -> str:
    return text if len(text) <= limit else text[:limit].rstrip() + "…"


class SourceMarkers:
    """Takes [S1] markers out of the stream and remembers which passages were cited; web markers [w3] become [1], [2]...
    in reading order. A marker can arrive in pieces, so text that could still become one is held back until it's
    settled. So is a link, because one the search didn't return is dropped."""

    _MARK = re.compile(r" ?\[[Sw]\d+(?:, ?[Sw]?\d+)*\]", re.I)
    _PARTIAL = re.compile(r" ?(?:\[(?:[Sw][\dSw, ]*)?)?$", re.I)
    _URL = re.compile(r"https?://[^\s<>\"')\]]+", re.I)
    _PARTIAL_URL = re.compile(r"(?:https?://\S*|https?:?/?|htt?|h)$", re.I)

    def __init__(self, count: int, web: list[WebResult] | None = None) -> None:
        self._count = count
        self._web = web if web is not None else []  # filled in by the search, after this is made
        self._held = ""
        self.used: list[int] = []
        self.web_used: list[WebResult] = []

    def feed(self, text: str) -> str:
        text = self._MARK.sub(self._take, self._held + text)
        ends = [self._PARTIAL.search(text), self._PARTIAL_URL.search(text) if self._web else None]
        at = min((m.start() for m in ends if m), default=len(text))
        self._held = text[at:]
        return self._links(text[:at])

    def flush(self) -> str:
        rest, self._held = self._held, ""
        return self._links(rest)

    def _take(self, m: re.Match[str]) -> str:
        kind, numbers = "s", []
        for letter, digits in re.findall(r"([Sw]?)(\d+)", m[0], re.I):
            kind, n = letter.lower() or kind, int(digits)
            if kind == "s":
                if 1 <= n <= self._count and n not in self.used:  # never surface a source the model invented
                    self.used.append(n)
            elif 1 <= n <= len(self._web):
                if self._web[n - 1] not in self.web_used:
                    self.web_used.append(self._web[n - 1])
                numbers.append(self.web_used.index(self._web[n - 1]) + 1)
        return f" [{', '.join(map(str, dict.fromkeys(numbers)))}]" if numbers else ""

    def _links(self, text: str) -> str:
        if not self._web:
            return text
        known = {w.url.rstrip("/") for w in self._web}

        def keep(m: re.Match[str]) -> str:
            url = m[0].rstrip(".,;:!?")
            return m[0] if url.rstrip("/") in known else m[0][len(url):]

        return self._URL.sub(keep, text)


def event(name: str, data: dict[str, Any]) -> str:
    return f"event: {name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


async def _pieces(turn: Turn) -> AsyncIterator[str]:
    """The model's text. A provider that fails before its first word hands over to the fallback; after that the learner
    has already read part of a reply, so the failure is theirs to retry."""
    candidates = [(get_llm(), get_settings().ai_text_model)]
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


_SEARCHING = object()


async def _words(turn: Turn) -> AsyncIterator[Any]:
    """The reply. When the learner allowed the web, the model may answer with a search request instead; that is never
    shown. The search runs (`_SEARCHING` says so) and a second call writes the reply."""
    if turn.web_status != "not_needed":
        async for piece in _pieces(turn):
            yield piece
        return
    head, writing = "", False
    async with aclosing(_pieces(turn)) as pieces:
        async for piece in pieces:
            if writing:
                yield piece
                continue
            head += piece
            start = head.lstrip()
            if not start.startswith(prompt.SEARCH) and not prompt.SEARCH.startswith(start):
                if turn.must_search:  # it answered, or said it can't, instead of searching as told
                    break
                writing = True
                yield head
    if writing:
        return
    request = head.strip()
    asks = request.startswith(prompt.SEARCH) and request.removeprefix(prompt.SEARCH).strip(" |")
    if turn.must_search and not asks:
        request = f"{prompt.SEARCH} {turn.must_search}"
    if not request.startswith(prompt.SEARCH):
        yield head
        return
    queries = web_search.clean_queries(request.splitlines()[0].removeprefix(prompt.SEARCH).split("|"))
    if not queries:
        turn.web_status = "unavailable"
    elif not await quotas.take_web_search(turn.user_id):
        turn.web_status = "daily_limit"
    else:
        yield _SEARCHING
        found = await web_search.search(queries)
        turn.web_status = "searched" if found.status == "ok" else found.status
        turn.web_results.extend(found.results)
    state = "results" if turn.web_results else "failed"
    turn.request.system = turn.system(state)
    turn.request.context["web"] = state
    if turn.web_results:
        turn.request.user = f"WEB RESULTS\n{web_context(turn.web_results)}\n\n{turn.request.user}"
    async for piece in _pieces(turn):
        yield piece


_saving: set[asyncio.Task] = set()  # keeps a save alive after the learner closes the chat


async def reply(turn: Turn) -> AsyncIterator[str]:
    """`searching` if it searches the web, `token` events, then `done` (or `error`)."""
    markers = SourceMarkers(len(turn.hits), turn.web_results)
    answer = ""
    settled = False  # finished or failed, rather than stopped by the learner

    def save(citations: list[CitationOut], web: list[WebSourceOut]) -> asyncio.Task[uuid.UUID | None]:
        nonlocal settled
        settled = True
        task = asyncio.create_task(_save(turn, answer, citations, web))
        _saving.add(task)
        task.add_done_callback(_saving.discard)
        return task

    try:
        async for piece in _words(turn):
            if piece is _SEARCHING:
                yield event("searching", {})
            elif text := markers.feed(piece):
                answer += text
                yield event("token", {"text": text})
        if text := markers.flush():
            answer += text
            yield event("token", {"text": text})
        citations, web = _citations(turn, markers), _web_sources(markers)
        history_id = await asyncio.shield(save(citations, web))  # finishes even if they leave now
        yield event("done", TutorDone(
            history_id=history_id, unsaved=store.enabled() and history_id is None, citations=citations,
            web_status=turn.web_status, web_sources=web).model_dump(mode="json"))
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
            save(_citations(turn, markers), _web_sources(markers))


def _citations(turn: Turn, markers: SourceMarkers) -> list[CitationOut]:
    return [CitationOut(
        document_id=h.document_id, document_title=h.document_title, chunk_id=h.chunk_id, page_number=h.page_number,
        page_unit=h.page_unit, section=h.section, snippet=h.content[:280], url=h.deep_link,
    ) for h in (turn.hits[n - 1] for n in markers.used)]


def _web_sources(markers: SourceMarkers) -> list[WebSourceOut]:
    return [WebSourceOut(number=i, title=w.title, url=w.url, site=site(w.url), published=w.published)
            for i, w in enumerate(markers.web_used, 1)]


async def _save(turn: Turn, answer: str, citations: list[CitationOut],
                web: list[WebSourceOut]) -> uuid.UUID | None:
    body = turn.body
    out = AskOut(answer=answer.strip(), grounded=bool(citations), citations=citations, general_explanation=None,
                 coverage_note=None if citations or web else NOT_FROM_NOTES, follow_up_questions=[],
                 documents_searched=sorted({h.document_id for h in turn.hits}, key=str),
                 web_status=turn.web_status, web_sources=web)
    try:
        async with user_session(turn.user_id) as db:
            return await save_answer(
                db, turn.user_id, question=body.message, embedding=turn.embedding, topic_id=body.topic_id,
                topic_title=turn.title, section=turn.section, thread_key=thread_key(body.topic_id, body.document_id),
                answer={**out.model_dump(mode="json", exclude={"history_id"}), "quote": body.quote})
    except Exception as exc:  # noqa: BLE001 - the learner already has the reply
        log.warning("tutor turn not saved: %s", type(exc).__name__)
        return None
