"""Provider adapters behind one internal search contract (blueprint v1.1 section 02).

* YouTube: Data API v3 search.list for discovery + videos.list for duration, captions, embeddability and status.
  Results are normalised into `learning_resources` (deduplicated by video id) so they double as the fallback cache.
* Curated catalogue: full-text search over `learning_resources` rows from enabled sources (NPTEL, SWAYAM, NCERT,
  Khan Academy, MIT OCW, OpenStax, plus YouTube rows already in the catalogue).

Only metadata the provider states is stored. Language, captions and level stay null when unknown.
"""

from __future__ import annotations

import hashlib
import logging
import re
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import httpx
from sqlalchemy import func, literal_column, select, text
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import quotas
from app.core.config import get_settings
from app.core.database import elevated
from app.core.redis import cache
from app.models import LearningResource, SourceRegistry
from app.modules.resources.ranking import tokens

log = logging.getLogger("studypilot.resources")
YT = "https://www.googleapis.com/youtube/v3"
_ISO_DUR = re.compile(r"^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$")


class ProviderUnavailable(Exception):
    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason  # "not_configured" | "quota_exhausted" | "daily_limit" | "provider_error"


def parse_iso_duration(value: str | None) -> int | None:
    if not value:
        return None
    m = _ISO_DUR.match(value)
    if not m:
        return None
    d, h, mi, s = (int(x or 0) for x in m.groups())
    return d * 86400 + h * 3600 + mi * 60 + s


def _parse_ts(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


@dataclass(slots=True)
class YouTubeHit:
    rank: int
    row: dict[str, Any]


def normalise_video(item: dict[str, Any], verified: dict[str, str]) -> dict[str, Any]:
    """Map a videos.list item to a learning_resources row. Never invents language, level or captions."""
    sn = item.get("snippet", {})
    cd = item.get("contentDetails", {})
    st = item.get("status", {})
    vid = item["id"]
    thumbs = sn.get("thumbnails", {})
    thumb = (thumbs.get("medium") or thumbs.get("high") or thumbs.get("default") or {}).get("url")
    channel_id = sn.get("channelId")
    embeddable = st.get("embeddable", True) is not False
    public = st.get("privacyStatus", "public") == "public" and st.get("uploadStatus", "processed") == "processed"
    lang = sn.get("defaultAudioLanguage") or sn.get("defaultLanguage")
    caption = cd.get("caption")
    return {
        "external_id": vid,
        "resource_type": "video",
        "title": (sn.get("title") or vid)[:500],
        "description": (sn.get("description") or "")[:2000] or None,
        "canonical_url": f"https://www.youtube.com/watch?v={vid}",
        "embed_url": f"https://www.youtube.com/embed/{vid}" if embeddable else None,
        "creator_name": sn.get("channelTitle"),
        "creator_external_id": channel_id,
        "creator_verified": bool(channel_id and channel_id in verified),
        "duration_seconds": parse_iso_duration(cd.get("duration")),
        "language": lang.lower() if lang else None,
        "captions_available": True if caption == "true" else None,  # "false" can mean only auto-captions exist
        "level": None,
        "access_type": "free",
        "licence": "youtube" if st.get("license") == "youtube" else st.get("license"),
        "attribution": f"{sn.get('channelTitle')} on YouTube" if sn.get("channelTitle") else "YouTube",
        "usage_policy": "embed_allowed" if embeddable else "link_only",
        "thumbnail_url": thumb,
        "published_at": _parse_ts(sn.get("publishedAt")),
        "metadata_json": {"channel_id": channel_id, "embeddable": embeddable, "made_for_kids": st.get("madeForKids"),
                          "verified_source": verified.get(channel_id or "")},
        "availability_status": "available" if public else "unavailable",
        "last_checked_at": datetime.now(UTC),
    }


async def _youtube_get(client: httpx.AsyncClient, path: str, params: dict[str, Any]) -> dict[str, Any]:
    r = await client.get(f"{YT}/{path}", params=params)
    if r.status_code == 403:
        reason = ""
        try:
            reason = r.json()["error"]["errors"][0]["reason"]
        except (KeyError, IndexError, ValueError):
            pass
        if "quota" in reason.lower() or "rateLimit" in reason:
            raise ProviderUnavailable("quota_exhausted")
        raise ProviderUnavailable("provider_error")
    if r.status_code >= 400:
        raise ProviderUnavailable("provider_error")
    return r.json()


async def youtube_videos(ids: list[str]) -> list[dict[str, Any]]:
    key = get_settings().youtube_api_key.get_secret_value()
    if not key:
        raise ProviderUnavailable("not_configured")
    out: list[dict[str, Any]] = []
    try:
        async with httpx.AsyncClient(timeout=10) as c:
            for i in range(0, len(ids), 50):
                data = await _youtube_get(c, "videos", {"part": "snippet,contentDetails,status",
                                                        "id": ",".join(ids[i:i + 50]), "key": key})
                out.extend(data.get("items", []))
    except httpx.HTTPError as exc:
        raise ProviderUnavailable("provider_error") from exc
    return out


async def youtube_search(query: str, language: str | None, max_results: int = 15,
                         user_id: uuid.UUID | None = None) -> list[YouTubeHit]:
    """Live search with a shared result cache, a per-learner daily allowance and an app-wide daily budget (both
    durable, see app.core.quotas). Cached results cost nothing. Raises ProviderUnavailable."""
    settings = get_settings()
    key = settings.youtube_api_key.get_secret_value()
    if not key:
        raise ProviderUnavailable("not_configured")
    ck = "yt2:" + hashlib.sha256(f"{query.casefold()}|{language}|{max_results}".encode()).hexdigest()
    cached = await cache.get_json(ck)
    if cached is not None:
        return [YouTubeHit(h["rank"], _revive(h["row"])) for h in cached]
    refused = await quotas.take_video_search(user_id)
    if refused:
        raise ProviderUnavailable(refused)
    params = {"part": "snippet", "type": "video", "q": query, "maxResults": max_results, "safeSearch": "strict",
              "videoEmbeddable": "any", "key": key}
    if language:
        params["relevanceLanguage"] = language
    try:
        async with httpx.AsyncClient(timeout=10) as c:
            data = await _youtube_get(c, "search", params)
    except httpx.HTTPError as exc:
        raise ProviderUnavailable("provider_error") from exc
    ids: list[str] = []
    for item in data.get("items", []):
        vid = item.get("id", {}).get("videoId")
        if vid and vid not in ids:
            ids.append(vid)
    if not ids:
        return []
    order = {vid: i + 1 for i, vid in enumerate(ids)}
    verified = settings.youtube_verified_channels
    hits = [YouTubeHit(order[v["id"]], normalise_video(v, verified)) for v in await youtube_videos(ids)]
    hits.sort(key=lambda h: h.rank)
    await cache.set_json(ck, [{"rank": h.rank, "row": _freeze(h.row)} for h in hits], settings.resource_cache_seconds)
    return hits


def _freeze(row: dict[str, Any]) -> dict[str, Any]:
    return {k: (v.isoformat() if isinstance(v, datetime) else v) for k, v in row.items()}


def _revive(row: dict[str, Any]) -> dict[str, Any]:
    return {k: (_parse_ts(v) if k in ("published_at", "last_checked_at") and isinstance(v, str) else v)
            for k, v in row.items()}


async def source_by_code(db: AsyncSession, code: str) -> SourceRegistry | None:
    return (await db.execute(select(SourceRegistry).where(SourceRegistry.provider_code == code))).scalar_one_or_none()


async def upsert_catalogue(db: AsyncSession, source_id: Any, rows: list[dict[str, Any]]) -> dict[str, Any]:
    """Insert or refresh canonical records (server-only table, so this runs elevated). Moderation states
    (suppressed/blocked) are never overwritten by a provider refresh. Returns external_id -> resource id."""
    if not rows:
        return {}
    async with elevated(db):
        stmt = pg_insert(LearningResource).values([{**r, "source_id": source_id} for r in rows])
        keep_moderation = text(
            "CASE WHEN learning_resources.availability_status IN ('suppressed', 'blocked') "
            "THEN learning_resources.availability_status ELSE excluded.availability_status END")
        refreshed = {c: getattr(stmt.excluded, c) for c in (
            "title", "description", "embed_url", "creator_name", "creator_verified", "duration_seconds", "language",
            "captions_available", "licence", "attribution", "usage_policy", "thumbnail_url", "published_at",
            "metadata_json", "last_checked_at")}
        stmt = stmt.on_conflict_do_update(
            index_elements=["source_id", "external_id"],
            set_={**refreshed, "availability_status": keep_moderation},
        ).returning(LearningResource.external_id, LearningResource.id)
        return {ext: rid for ext, rid in (await db.execute(stmt)).all()}


async def catalogue_search(db: AsyncSession, text_query: str, limit: int = 40) -> list[tuple[Any, float]]:
    """OR-of-terms full-text search over the shared catalogue (RLS hides suppressed/blocked/disabled rows)."""
    terms = [w for w in (re.sub(r"[^\w]", "", t) for t in sorted(tokens(text_query))[:16]) if w]
    if not terms:
        return []
    tsq = func.to_tsquery("simple", " | ".join(f"{w}:*" for w in terms))
    rank = func.ts_rank_cd(literal_column("learning_resources.search_tsv"), tsq)
    stmt = (select(LearningResource.id, rank)
            .where(literal_column("learning_resources.search_tsv").op("@@")(tsq))
            .order_by(rank.desc()).limit(limit))
    return [(rid, float(r)) for rid, r in (await db.execute(stmt)).all()]
