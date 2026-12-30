"""Web search for the AI tutor (Tavily). Only used when a learner turns it on for a question or asks for a search.
`search` never raises: an outage becomes a status the answer can mention, so it can't cost the learner their answer."""

from __future__ import annotations

import asyncio
import logging
import re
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


_PLACE = r"(?:the\s+)?(?:web|internet|google)\b(?!\s*-?\s*(?:pages?|sites?|apps?|dev|sockets?|servers?|browsers?)\b)"
# An instruction, so it opens the message or a clause: "how do search engines search the web?" and "don't search the
# web" aren't one.
_ASKED = re.compile(
    r"(?:^|[.!?,;:\n]\s*|\b(?:please|pls|kindly|(?:can|could|will|would)\s+(?:you|u))\s+)(?:please\s+|just\s+|also\s+)?"
    rf"(?:(?:search|check|browse|surf|look)\s+(?:(?:on|in|through)\s+)?{_PLACE}|(?:search|look)\s+online\b|"
    rf"(?:search|look|check|find)\s+(?:it|this|that)\s+(?:up\s+)?(?:on\s+{_PLACE}|online\b)|"
    rf"(?:search|look)\s+(?:for|up)\s+(?P<topic>[^.?!\n]{{2,200}}?)\s+(?:on\s+{_PLACE}|online\b)|"
    r"google\s+(?:it|this|that|for)\b|web\s+search\b(?=\s*[:,-]|\s+(?:for|about)\b))", re.I)
_LEAD = re.compile(r"^(?:[\s:,.;-]+|(?:and|then|for|about|to find(?: out)?|tell me|please)\b)+", re.I)
_EMPTY_WORDS = frozenset("it its this that these those the for and you your can could please now again more about me "
                         "answer check tell find out first".split())


def asked_for(message: str) -> str | None:
    """None unless the message itself tells the tutor to search the web. Otherwise what to look up, or "" when only
    the chat can say ("search the web for it")."""
    m = _ASKED.search(message)
    if not m:
        return None
    rest = " ".join(f"{message[:m.start()]} {m['topic'] or ''} {message[m.end():]}".split())
    rest = _LEAD.sub("", rest).rstrip(" .!,;:")
    return rest if any(len(w) > 2 and w not in _EMPTY_WORDS for w in re.findall(r"\w+", rest.lower())) else ""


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
