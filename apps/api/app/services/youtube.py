"""A YouTube video's title from the public oEmbed endpoint. It needs no API key."""

from __future__ import annotations

import logging

import httpx

log = logging.getLogger("studypilot.youtube")
OEMBED_URL = "https://www.youtube.com/oembed"
TIMEOUT_SECONDS = 4.0


async def oembed_title(url: str) -> str | None:
    """The video's title, or None when YouTube can't give one (private, removed, slow or unreachable).
    Never raises: saving a link must not depend on it."""
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS) as c:
            r = await c.get(OEMBED_URL, params={"url": url, "format": "json"})
            r.raise_for_status()
            title = r.json().get("title")
    except (httpx.HTTPError, ValueError, AttributeError) as exc:
        log.info("youtube oembed lookup failed: %s", type(exc).__name__)
        return None
    return title.strip()[:300] or None if isinstance(title, str) else None
