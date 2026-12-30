"""Web search for the AI tutor (Tavily). Only used when a learner turns it on for a question. `search` never raises:
an outage becomes a status the answer can mention, so it can't cost the learner their answer."""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass, field
from typing import Any, Literal
from urllib.parse import urlsplit

import httpx

from app.core.config import get_settings

log = logging.getLogger("studypilot.web_search")
ENDPOINT = "https://api.tavily.com/search"
MAX_QUERIES = 3
MAX_QUERY_CHARS = 200
SNIPPET_CHARS = 700

SearchStatus = Literal["ok", "no_results", "unavailable"]


@dataclass(slots=True)
class WebResult:
    ref: str  # w1, w2...: what the model cites, so it never has to write a URL
    title: str
    url: str
    content: str
    published: str | None = None


@dataclass(slots=True)
class WebSearch:
    status: SearchStatus
    results: list[WebResult] = field(default_factory=list)


def enabled() -> bool:
    return bool(get_settings().tavily_api_key.get_secret_value())


def clean_queries(queries: list[str]) -> list[str]:
    out: list[str] = []
    for q in queries:
        q = " ".join(q.split())[:MAX_QUERY_CHARS]
        if len(q) >= 2 and q.lower() not in {x.lower() for x in out}:
            out.append(q)
    return out[:MAX_QUERIES]


async def _one(client: httpx.AsyncClient, query: str) -> list[dict[str, Any]] | None:
    s = get_settings()
    try:
        r = await client.post(
            ENDPOINT, headers={"Authorization": f"Bearer {s.tavily_api_key.get_secret_value()}"},
            json={"query": query, "max_results": s.web_search_max_results, "search_depth": "basic",
                  "include_answer": False})
        r.raise_for_status()
        rows = r.json().get("results") or []
        return [x for x in rows if isinstance(x, dict)]
    except (httpx.HTTPError, ValueError, AttributeError) as exc:
        status = exc.response.status_code if isinstance(exc, httpx.HTTPStatusError) else None
        log.warning("web search failed: %s %s", type(exc).__name__, status or "")  # never the learner's query
        return None


async def search(queries: list[str]) -> WebSearch:
    """Run the queries together and merge their results, best of each first, without repeats."""
    if not enabled() or not queries:
        return WebSearch("unavailable")
    async with httpx.AsyncClient(timeout=get_settings().web_search_timeout_seconds) as client:
        batches = await asyncio.gather(*(_one(client, q) for q in queries))
    if all(b is None for b in batches):
        return WebSearch("unavailable")
    results: list[WebResult] = []
    seen: set[str] = set()
    for rank in range(max((len(b) for b in batches if b), default=0)):
        for b in batches:
            row = b[rank] if b and rank < len(b) else None
            url = str((row or {}).get("url") or "").strip()
            content = " ".join(str((row or {}).get("content") or "").split())[:SNIPPET_CHARS]
            if not content or urlsplit(url).scheme not in ("http", "https") or url in seen:
                continue
            seen.add(url)
            results.append(WebResult(f"w{len(results) + 1}", str(row.get("title") or url).strip()[:200],  # type: ignore[union-attr]
                                     url, content, str(row.get("published_date") or "") or None))  # type: ignore[union-attr]
    return WebSearch("ok" if results else "no_results", results)
