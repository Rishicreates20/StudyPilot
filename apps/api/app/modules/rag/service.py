"""Hybrid retrieval over the learner's own document chunks: pgvector cosine similarity + Postgres full-text
search, fused with reciprocal-rank fusion. Every query is filtered by the authenticated owner (and runs under
RLS), restricted to ready documents, and optionally to the selected document ids."""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass
from datetime import datetime
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.provider import ProviderError, get_embedder
from app.core.errors import UpstreamUnavailable
from app.models import Document, DocumentChunk
from app.modules.history import store
from app.services.temporal import Recall, ago, stamp
from app.services.web_search import WebResult

RRF_K = 60


@dataclass(slots=True)
class Hit:
    chunk_id: uuid.UUID
    document_id: uuid.UUID
    document_title: str
    source_type: str
    external_url: str | None
    page_number: int | None
    section: str | None
    content: str
    score: float

    @property
    def page_unit(self) -> str:
        if self.page_number is None:
            return "none"
        return "seconds" if self.source_type == "youtube" else "page"

    @property
    def deep_link(self) -> str | None:
        if self.source_type == "youtube" and self.external_url and self.page_number is not None:
            sep = "&" if "?" in self.external_url else "?"
            return f"{self.external_url}{sep}t={self.page_number}s"
        return self.external_url


async def embed_query(query: str) -> list[float]:
    try:
        [vec] = await get_embedder().embed([query], "query")
    except ProviderError as exc:
        raise UpstreamUnavailable("Search is temporarily unavailable. Try again shortly.",
                                  code="EMBEDDING_UNAVAILABLE", retryable=exc.retryable) from exc
    return vec


async def retrieve(db: AsyncSession, *, user_id: uuid.UUID, query: str,
                   document_ids: list[uuid.UUID] | None = None, top_k: int = 6,
                   candidates: int = 30, query_vec: list[float] | None = None) -> list[Hit]:
    base = (
        select(DocumentChunk, Document.title, Document.source_type, Document.external_url)
        .join(Document, Document.id == DocumentChunk.document_id)
        .where(DocumentChunk.user_id == user_id, Document.user_id == user_id,
               Document.status.in_(("ready", "partial")))
    )
    if document_ids:
        base = base.where(DocumentChunk.document_id.in_(document_ids))

    ranks: dict[uuid.UUID, float] = {}
    rows: dict[uuid.UUID, tuple] = {}

    qvec = query_vec if query_vec is not None else await embed_query(query)
    vec_stmt = (base.where(DocumentChunk.embedding.is_not(None))
                .order_by(DocumentChunk.embedding.cosine_distance(qvec)).limit(candidates))
    for rank, row in enumerate((await db.execute(vec_stmt)).all(), start=1):
        cid = row[0].id
        ranks[cid] = ranks.get(cid, 0.0) + 1.0 / (RRF_K + rank)
        rows[cid] = row

    tsq = func.websearch_to_tsquery("simple", query)
    fts_stmt = (base.where(DocumentChunk.content_tsv.op("@@")(tsq))
                .order_by(func.ts_rank_cd(DocumentChunk.content_tsv, tsq).desc()).limit(candidates))
    for rank, row in enumerate((await db.execute(fts_stmt)).all(), start=1):
        cid = row[0].id
        ranks[cid] = ranks.get(cid, 0.0) + 1.0 / (RRF_K + rank)
        rows[cid] = row

    best = sorted(ranks.items(), key=lambda kv: kv[1], reverse=True)[:top_k]
    hits = []
    for cid, score in best:
        chunk, title, stype, url = rows[cid]
        hits.append(Hit(chunk_id=chunk.id, document_id=chunk.document_id, document_title=title, source_type=stype,
                        external_url=url, page_number=chunk.page_number, section=chunk.section,
                        content=chunk.content, score=score))
    return hits


def hits_context(hits: list[Hit]) -> str:
    from app.ai.prompts import untrusted_block

    return "\n\n".join(
        untrusted_block("source_excerpt", h.content, chunk_id=h.chunk_id, document=h.document_title,
                        page=h.page_number if h.page_unit == "page" else None,
                        timestamp_seconds=h.page_number if h.page_unit == "seconds" else None,
                        section=h.section)
        for h in hits
    )


# ---------------------------------------------------------------------------------------------------------
# Past questions and web results for one answer
# ---------------------------------------------------------------------------------------------------------
PAST_ANSWER_CHARS = 1200
_MARKER = re.compile(r"[ \t]*\[\s*(w\d+(?:\s*[,;]\s*w\d+)*)\s*\]", re.I)
_URL = re.compile(r"https?://[^\s<>\"')\]]+", re.I)


@dataclass(slots=True)
class PastQuestions:
    context: str  # the prompt block, including "nothing saved" so the model never has to guess
    by_ref: dict[str, dict]


async def past_questions(user_id: uuid.UUID, recall: Recall, *, now: datetime, tz: ZoneInfo,
                         embedding: list[float] | None) -> PastQuestions:
    """The learner's saved questions that `recall` refers to, each with its exact local time."""
    from app.ai.prompts import untrusted_block

    r = recall.range
    try:
        dated, about = await store.recall(user_id, start=r.start if r else None, end=r.end if r else None,
                                          words=recall.words, embedding=embedding)
    except store.HistoryUnavailable:
        return PastQuestions("Past questions: they can't be read right now. Tell the learner to try again shortly.", {})
    by_ref: dict[str, dict] = {}

    def lines(rows: list[dict]) -> list[str]:
        out = []
        for row in rows:
            ref = f"q{len(by_ref) + 1}"
            by_ref[ref] = row
            a = row["answer"]
            text = " ".join(filter(None, [a.get("answer"), a.get("general_explanation")]))
            out.append(f"{ref} | {stamp(row['created_at'], tz)} ({ago(now - row['created_at'])})\n"
                       f"Question: {row['question']}\nAnswer then: {text[:PAST_ANSWER_CHARS]}")
        return out

    parts = []
    if r:
        bounds = f"{stamp(r.start, tz)} to {stamp(r.end, tz)}"
        parts.append(f"Saved {r.label} ({bounds}): {len(dated) or 'nothing was saved'}")
    elif not recall.words:
        parts.append(f"The learner's latest questions, oldest first: {len(dated) or 'nothing is saved yet'}")
    parts += lines(dated)
    if recall.words:
        subject = f"{'Others about' if dated else 'About'} {', '.join(recall.words)}"
        parts.append(f"{subject}: {len(about) or 'nothing found'}")
        parts += lines(about)
    return PastQuestions(untrusted_block("past_questions", "\n\n".join(parts)), by_ref)


def web_context(results: list[WebResult]) -> str:
    from app.ai.prompts import untrusted_block

    return "\n\n".join(untrusted_block("web_result", f"{w.title}\n{w.content}", ref=w.ref, site=site(w.url),
                                       published=w.published) for w in results)


def site(url: str) -> str:
    return (urlsplit(url).hostname or url).removeprefix("www.")


def cite_web(texts: list[str | None], refs: list[str],
             results: list[WebResult]) -> tuple[list[str | None], list[WebResult]]:
    """Turn [w3] markers into [1], [2]... in reading order. Markers for results that don't exist are dropped, and so is
    any link the model typed that the search didn't return. Returns (texts, cited results in number order)."""
    known = {w.ref: w for w in results}
    urls = {w.url.rstrip("/") for w in results}
    order: list[str] = []

    def number(m: re.Match[str]) -> str:
        nums = []
        for ref in re.findall(r"w\d+", m[1].lower()):
            if ref in known:
                if ref not in order:
                    order.append(ref)
                nums.append(order.index(ref) + 1)
        return f" [{', '.join(map(str, dict.fromkeys(nums)))}]" if nums else ""

    def link(m: re.Match[str]) -> str:
        url = m[0].rstrip(".,;:!?")
        return m[0] if url.rstrip("/") in urls else m[0][len(url):]

    out = [_URL.sub(link, _MARKER.sub(number, t)) if t else t for t in texts]
    order += [r for r in dict.fromkeys(x.strip("[] ").lower() for x in refs) if r in known and r not in order]
    return out, [known[r] for r in order]
