"""Hybrid retrieval over the learner's own document chunks: pgvector cosine similarity + Postgres full-text
search, fused with reciprocal-rank fusion. Every query is filtered by the authenticated owner (and runs under
RLS), restricted to ready documents, and optionally to the selected document ids."""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.provider import ProviderError, get_embedder
from app.core.errors import UpstreamUnavailable
from app.models import Document, DocumentChunk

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
