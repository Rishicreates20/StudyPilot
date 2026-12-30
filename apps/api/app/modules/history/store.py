"""Learners' saved AI questions and answers, kept in their own Postgres database (HISTORY_DATABASE_URL, e.g. Neon),
apart from the main Supabase database.

A second database gets none of the main one's protection for free, so this module is the only way in and:
  * every function takes the learner's id and every statement filters by it (there is no row-level security here);
  * account deletion and data export call `delete_all` and `export_all` (nothing cascades between databases);
  * `save` never raises, so an outage here can't cost a learner their answer.

The table is created (or given its newer columns) the first time that's needed, so a new empty database works as soon
as its URL is set. Rows with a `thread_key` are turns of a live tutor chat; the rest are one-off questions.
"""

from __future__ import annotations

import asyncio
import json
import logging
import ssl
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import datetime
from typing import Any

import asyncpg

from app.core.config import get_settings
from app.core.errors import UpstreamUnavailable

log = logging.getLogger("studypilot.history")

CONNECT_TIMEOUT = 5.0  # a sleeping Neon database takes a moment to wake
COMMAND_TIMEOUT = 8.0
SAVE_TIMEOUT = 6.0  # the learner is waiting for the answer
RELATED_LIMIT = 5
RELATED_MAX_DISTANCE = 0.35  # cosine distance; further than this is usually another subject
RECALL_LIMIT = 20  # past questions shown to the model for one time range
RECALL_LATEST = 10  # and when the learner only says "earlier"

# The lock stops two first requests from creating the table at the same moment.
SCHEMA = """
begin;
select pg_advisory_xact_lock(7420119);
create extension if not exists vector;
create table if not exists ai_questions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null,
  question    text not null,
  topic_id    uuid,
  topic_title text,
  section     text,
  answer      jsonb not null,
  search_text text not null,
  embedding   vector({dims}),
  created_at  timestamptz not null default now()
);
alter table ai_questions add column if not exists thread_key text;
create index if not exists ai_questions_user_idx on ai_questions (user_id, created_at desc, id desc);
create index if not exists ai_questions_thread_idx on ai_questions (user_id, thread_key, created_at desc, id desc);
commit;
"""

COLUMNS = "id, question, topic_id, topic_title, section, answer, created_at"


class HistoryUnavailable(UpstreamUnavailable):
    code = "HISTORY_UNAVAILABLE"
    message = "Your question history is unavailable right now. Try again shortly."


def enabled() -> bool:
    return bool(get_settings().history_dsn)


def _tls() -> ssl.SSLContext | bool:
    if get_settings().history_db_host in ("localhost", "127.0.0.1", "::1", "db"):
        return False
    import certifi

    return ssl.create_default_context(cafile=certifi.where())


@asynccontextmanager
async def _connect() -> AsyncIterator[asyncpg.Connection]:
    # One short connection per request, without prepared statements: safe on serverless hosts and through Neon's pooler.
    conn = await asyncpg.connect(get_settings().history_dsn, ssl=_tls(), timeout=CONNECT_TIMEOUT,
                                 command_timeout=COMMAND_TIMEOUT, statement_cache_size=0)
    try:
        yield conn
    finally:
        try:
            await conn.close(timeout=2)
        except Exception:  # noqa: BLE001 - the work is done; a failed goodbye doesn't matter
            conn.terminate()


async def _run[T](work: Callable[[asyncpg.Connection], Awaitable[T]]) -> T:
    try:
        async with _connect() as conn:
            try:
                return await work(conn)
            except (asyncpg.UndefinedTableError, asyncpg.UndefinedColumnError):
                await conn.execute(SCHEMA.format(dims=int(get_settings().embedding_dimensions)))
                return await work(conn)
    except (asyncpg.PostgresError, asyncpg.InterfaceError, OSError, TimeoutError) as exc:
        log.warning("history database error: %s", type(exc).__name__)
        raise HistoryUnavailable() from exc


def _row(r: asyncpg.Record) -> dict[str, Any]:
    d = dict(r)
    d["answer"] = json.loads(d["answer"])
    return d


def _vector(v: list[float] | None) -> str | None:
    return None if v is None else "[" + ",".join(f"{x:.7g}" for x in v) + "]"


async def save(user_id: uuid.UUID, *, question: str, answer: dict[str, Any], embedding: list[float] | None,
               topic_id: uuid.UUID | None = None, topic_title: str | None = None,
               section: str | None = None, thread_key: str | None = None) -> uuid.UUID | None:
    """Keep one question and its answer. Returns its id, or None when history is off or the save failed."""
    if not enabled():
        return None
    titles = {c["document_title"] for c in answer.get("citations", [])}
    titles |= {w["title"] for w in answer.get("web_sources", [])}
    search = "\n".join(filter(None, [question, topic_title, section, answer.get("answer"),
                                     answer.get("general_explanation"), *sorted(titles)]))

    async def work(c: asyncpg.Connection) -> uuid.UUID:
        return await c.fetchval(
            "insert into ai_questions "
            "(user_id, question, topic_id, topic_title, section, answer, search_text, embedding, thread_key) "
            "values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8::text::vector, $9) returning id",
            user_id, question, topic_id, topic_title, section, json.dumps(answer, ensure_ascii=False), search,
            _vector(embedding), thread_key)

    try:
        return await asyncio.wait_for(_run(work), SAVE_TIMEOUT)
    except Exception as exc:  # noqa: BLE001 - the answer matters more than its copy
        log.warning("question not saved to history: %s", type(exc).__name__)
        return None


def _like(word: str) -> str:
    return "%" + word.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


async def page(user_id: uuid.UUID, *, words: list[str], before: tuple[datetime, uuid.UUID] | None,
               limit: int, embedding: list[float] | None = None) -> tuple[list[dict], list[dict]]:
    """Newest first. Returns (questions containing every word, questions close in meaning that don't)."""

    async def work(c: asyncpg.Connection) -> tuple[list[dict], list[dict]]:
        patterns = [_like(w) for w in words]
        ts, last = before or (None, None)
        rows = await c.fetch(
            f"select {COLUMNS} from ai_questions where user_id = $1 "  # noqa: S608 - constant column list
            "and (cardinality($2::text[]) = 0 or search_text ilike all($2::text[])) "
            "and ($3::timestamptz is null or (created_at, id) < ($3::timestamptz, $4::uuid)) "
            "order by created_at desc, id desc limit $5", user_id, patterns, ts, last, limit)
        related = []
        if embedding is not None and patterns:
            related = await c.fetch(
                f"select {COLUMNS} from (select *, embedding <=> $3::text::vector as distance "  # noqa: S608
                "from ai_questions where user_id = $1 and embedding is not null "
                "and not (search_text ilike all($2::text[]))) q "
                "where distance <= $4 order by distance limit $5",
                user_id, patterns, _vector(embedding), RELATED_MAX_DISTANCE, RELATED_LIMIT)
        return [_row(r) for r in rows], [_row(r) for r in related]

    return await _run(work)


async def thread(user_id: uuid.UUID, thread_key: str, limit: int) -> list[dict]:
    """One tutor chat, oldest turn first (the latest `limit` turns)."""

    async def work(c: asyncpg.Connection) -> list[dict]:
        rows = await c.fetch(
            f"select {COLUMNS} from ai_questions where user_id = $1 and thread_key = $2 "  # noqa: S608
            "order by created_at desc, id desc limit $3", user_id, thread_key, limit)
        return [_row(r) for r in reversed(rows)]

    return await _run(work)


@dataclass(slots=True)
class Memory:
    """What the tutor remembers for one turn. Every list is oldest first."""

    recent: list[dict]  # this chat's latest turns, whole
    log: list[dict]  # the learner's latest questions anywhere
    in_range: list[dict]  # questions from the dates the learner named
    related: list[dict]  # questions close in meaning from outside `recent`


async def tutor_memory(user_id: uuid.UUID, thread_key: str, *, embedding: list[float] | None,
                 between: tuple[datetime, datetime] | None, recent: int = 8, log_size: int = 12,
                 range_size: int = 20, related: int = 3) -> Memory:
    async def work(c: asyncpg.Connection) -> Memory:
        chat = await c.fetch(
            f"select {COLUMNS} from ai_questions where user_id = $1 and thread_key = $2 "  # noqa: S608
            "order by created_at desc, id desc limit $3", user_id, thread_key, recent)
        latest = await c.fetch(
            f"select {COLUMNS} from ai_questions where user_id = $1 "  # noqa: S608
            "order by created_at desc, id desc limit $2", user_id, log_size)
        dated = await c.fetch(
            f"select {COLUMNS} from ai_questions where user_id = $1 "  # noqa: S608
            "and created_at >= $2 and created_at < $3 order by created_at desc, id desc limit $4",
            user_id, *between, range_size) if between else []
        near = await c.fetch(
            f"select {COLUMNS} from (select *, embedding <=> $2::text::vector as distance "  # noqa: S608
            "from ai_questions where user_id = $1 and embedding is not null and id <> all($3::uuid[])) q "
            "where distance <= $4 order by distance limit $5",
            user_id, _vector(embedding), [r["id"] for r in chat], RELATED_MAX_DISTANCE, related) if embedding else []
        return Memory(recent=[_row(r) for r in reversed(chat)], log=[_row(r) for r in reversed(latest)],
                      in_range=[_row(r) for r in reversed(dated)],
                      related=sorted((_row(r) for r in near), key=lambda r: r["created_at"]))

    return await _run(work)


async def recall(user_id: uuid.UUID, *, start: datetime | None, end: datetime | None, words: list[str],
                 embedding: list[float] | None) -> tuple[list[dict], list[dict]]:
    """What a question about past questions refers to, oldest first: (saved in the time range, about the subject).
    With neither a range nor subject words, the first list is the learner's latest questions."""

    async def work(c: asyncpg.Connection) -> tuple[list[dict], list[dict]]:
        # A plain plural "s" is dropped so "derivatives" also finds "derivative".
        patterns = [_like(w[:-1] if len(w) > 4 and w.endswith("s") else w) for w in words]
        dated: list[asyncpg.Record] = []
        if start is not None or not patterns:
            dated = await c.fetch(
                f"select {COLUMNS} from ai_questions where user_id = $1 "  # noqa: S608 - constant column list
                "and ($2::timestamptz is null or (created_at >= $2 and created_at < $3::timestamptz)) "
                "order by created_at desc, id desc limit $4",
                user_id, start, end, RECALL_LIMIT if start is not None else RECALL_LATEST)
        about: list[asyncpg.Record] = []
        if patterns:
            about = await c.fetch(
                f"select {COLUMNS} from (select *, "  # noqa: S608
                "(select count(*) from unnest($2::text[]) p where search_text ilike p) as matched, "
                "embedding <=> $3::text::vector as distance from ai_questions where user_id = $1) q "
                "where matched > 0 or distance <= $4 "
                "order by matched desc, distance nulls last, created_at desc limit $5",
                user_id, patterns, _vector(embedding), RELATED_MAX_DISTANCE, RELATED_LIMIT)
        ids = {r["id"] for r in dated}
        return ([_row(r) for r in reversed(dated)],
                sorted((_row(r) for r in about if r["id"] not in ids), key=lambda r: r["created_at"]))

    return await _run(work)


async def get(user_id: uuid.UUID, id_: uuid.UUID) -> dict[str, Any] | None:
    async def work(c: asyncpg.Connection) -> dict[str, Any] | None:
        r = await c.fetchrow(f"select {COLUMNS} from ai_questions where id = $1 and user_id = $2",  # noqa: S608
                             id_, user_id)
        return _row(r) if r else None

    return await _run(work)


async def delete(user_id: uuid.UUID, id_: uuid.UUID) -> bool:
    async def work(c: asyncpg.Connection) -> bool:
        return await c.execute("delete from ai_questions where id = $1 and user_id = $2", id_, user_id) == "DELETE 1"

    return await _run(work)


async def delete_all(user_id: uuid.UUID) -> int:
    if not enabled():
        return 0

    async def work(c: asyncpg.Connection) -> int:
        return int((await c.execute("delete from ai_questions where user_id = $1", user_id)).split()[-1])

    return await _run(work)


async def export_all(user_id: uuid.UUID) -> list[dict[str, Any]]:
    if not enabled():
        return []

    async def work(c: asyncpg.Connection) -> list[dict[str, Any]]:
        rows = await c.fetch(f"select {COLUMNS} from ai_questions where user_id = $1 order by created_at",  # noqa: S608
                             user_id)
        return [_row(r) for r in rows]

    return await _run(work)
