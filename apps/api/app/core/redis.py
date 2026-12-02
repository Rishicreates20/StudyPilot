"""Redis client (optional) for rate limiting and caching, with in-process fallbacks.

When REDIS_URL is unset (e.g. local dev) the API still works: rate limits and caches are kept per process.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from typing import Any

from app.core.config import get_settings

log = logging.getLogger("studypilot.redis")
_client: Any = None


def get_redis() -> Any | None:
    global _client
    url = get_settings().redis_url
    if not url:
        return None
    if _client is None:
        import redis.asyncio as aioredis

        _client = aioredis.from_url(url, encoding="utf-8", decode_responses=True)
    return _client


async def close_redis() -> None:
    global _client
    if _client is not None:
        await _client.aclose()
        _client = None


class RateLimiter:
    """Fixed-window counter. Redis when available, otherwise a per-process dict."""

    def __init__(self) -> None:
        self._local: dict[str, tuple[int, float]] = {}
        self._lock = asyncio.Lock()

    async def hit(self, key: str, limit: int, window_seconds: int) -> tuple[bool, int]:
        if limit <= 0:
            return True, 0
        now = time.time()
        window = int(now // window_seconds)
        retry_after = int(window_seconds - (now % window_seconds)) + 1
        redis = get_redis()
        if redis is not None:
            try:
                rkey = f"{key}:{window}"
                pipe = redis.pipeline()
                pipe.incr(rkey)
                pipe.expire(rkey, window_seconds + 1)
                count, _ = await pipe.execute()
                return int(count) <= limit, retry_after
            except Exception as exc:  # noqa: BLE001 - fail open on cache outage
                log.warning("rate limiter redis error, failing open: %s", exc)
                return True, 0
        async with self._lock:
            count, win = self._local.get(key, (0, window))
            if win != window:
                count = 0
            count += 1
            self._local[key] = (count, window)
            if len(self._local) > 100_000:
                self._local.clear()
        return count <= limit, retry_after


_limiter = RateLimiter()


def get_rate_limiter() -> RateLimiter:
    return _limiter


class Cache:
    def __init__(self) -> None:
        self._local: dict[str, tuple[float, str]] = {}

    async def get_json(self, key: str) -> Any | None:
        redis = get_redis()
        raw: str | None = None
        if redis is not None:
            try:
                raw = await redis.get(key)
            except Exception:  # noqa: BLE001
                raw = None
        else:
            item = self._local.get(key)
            if item and item[0] > time.time():
                raw = item[1]
        return json.loads(raw) if raw else None

    async def set_json(self, key: str, value: Any, ttl: int) -> None:
        raw = json.dumps(value, ensure_ascii=False)
        redis = get_redis()
        if redis is not None:
            try:
                await redis.set(key, raw, ex=ttl)
            except Exception:  # noqa: BLE001
                pass
            return
        if len(self._local) > 5000:
            self._local.clear()
        self._local[key] = (time.time() + ttl, raw)


cache = Cache()
