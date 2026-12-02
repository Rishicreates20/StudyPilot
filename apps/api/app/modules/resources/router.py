"""Learning-resource discovery through the YouTube Data API v3 (search + videos.list for durations)."""

from __future__ import annotations

import hashlib
import re
import uuid
from datetime import UTC, datetime
from typing import Literal

import httpx
from fastapi import APIRouter, Depends, Query
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import NotConfigured, UpstreamUnavailable, ValidationFailed
from app.core.redis import cache
from app.core.security import CurrentUser, get_current_user, get_db, rate_limit
from app.models import Resource, RoadmapTopic
from app.modules.common import get_owned, screen_text
from app.schemas.misc import ResourceList, ResourceOut

router = APIRouter(prefix="/resources", tags=["resources"])
YT = "https://www.googleapis.com/youtube/v3"
_ISO_DUR = re.compile(r"^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$")
resource_rate_limit = rate_limit("resources", lambda s: 30)


def parse_iso_duration(value: str | None) -> int | None:
    if not value:
        return None
    m = _ISO_DUR.match(value)
    if not m:
        return None
    d, h, mi, s = (int(x or 0) for x in m.groups())
    return d * 86400 + h * 3600 + mi * 60 + s


async def search_youtube(query: str, language: str, duration: str, max_results: int) -> list[ResourceOut]:
    key = get_settings().youtube_api_key.get_secret_value()
    if not key:
        raise NotConfigured("Video suggestions aren't configured on the server.", code="RESOURCES_NOT_CONFIGURED")
    params = {"part": "snippet", "type": "video", "q": query, "maxResults": max_results, "safeSearch": "strict",
              "relevanceLanguage": language, "videoEmbeddable": "true", "key": key}
    if duration != "any":
        params["videoDuration"] = duration
    try:
        async with httpx.AsyncClient(timeout=10) as c:
            sr = await c.get(f"{YT}/search", params=params)
            if sr.status_code == 403:
                raise UpstreamUnavailable("Video search quota is used up for today. Try again later.",
                                          code="RESOURCE_QUOTA_EXCEEDED")
            sr.raise_for_status()
            ids = [i["id"]["videoId"] for i in sr.json().get("items", []) if i.get("id", {}).get("videoId")]
            if not ids:
                return []
            vr = await c.get(f"{YT}/videos", params={"part": "snippet,contentDetails", "id": ",".join(ids),
                                                     "key": key})
            vr.raise_for_status()
    except httpx.HTTPError as exc:
        raise UpstreamUnavailable("Video search is unavailable right now.", code="RESOURCE_PROVIDER_ERROR") from exc
    out = []
    for v in vr.json().get("items", []):
        sn = v.get("snippet", {})
        thumbs = sn.get("thumbnails", {})
        thumb = (thumbs.get("medium") or thumbs.get("high") or thumbs.get("default") or {}).get("url")
        out.append(ResourceOut(
            provider="youtube", external_id=v["id"], title=sn.get("title", ""),
            url=f"https://www.youtube.com/watch?v={v['id']}", channel_title=sn.get("channelTitle"),
            language=sn.get("defaultAudioLanguage") or sn.get("defaultLanguage") or language,
            duration_seconds=parse_iso_duration(v.get("contentDetails", {}).get("duration")),
            thumbnail_url=thumb, published_at=sn.get("publishedAt"),
        ))
    order = {vid: i for i, vid in enumerate(ids)}
    return sorted(out, key=lambda r: order.get(r.external_id, 99))


@router.get("", response_model=ResourceList, dependencies=[Depends(resource_rate_limit)])
async def find_resources(
    q: str | None = Query(default=None, max_length=200),
    topic_id: uuid.UUID | None = None,
    language: Literal["en", "hi", "or"] = "en",
    duration: Literal["any", "short", "medium", "long"] = Query(
        default="any", description="short < 4 min, medium 4-20 min, long > 20 min"),
    max_results: int = Query(default=10, ge=1, le=25),
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ResourceList:
    topic = None
    if topic_id:
        topic = await get_owned(db, RoadmapTopic, topic_id, user.id, what="topic")
    query = (q or (topic.title if topic else "")).strip()
    if not query:
        raise ValidationFailed("Give a search term or a topic.", details=[{"field": "q", "issue": "missing"}])
    await screen_text(user, "resources", query)
    ck = "yt:" + hashlib.sha256(f"{query.casefold()}|{language}|{duration}|{max_results}".encode()).hexdigest()
    cached = await cache.get_json(ck)
    items = [ResourceOut(**r) for r in cached] if cached is not None else None
    if items is None:
        items = await search_youtube(query, language, duration, max_results)
        await cache.set_json(ck, [i.model_dump() for i in items], get_settings().resource_cache_seconds)
    if topic and items:
        now = datetime.now(UTC)
        stmt = pg_insert(Resource).values([{
            "user_id": user.id, "topic_id": topic.id, "provider": r.provider, "external_id": r.external_id,
            "title": r.title, "url": r.url, "channel_title": r.channel_title, "language": r.language,
            "duration_seconds": r.duration_seconds, "thumbnail_url": r.thumbnail_url,
            "metadata": {"published_at": r.published_at, "query": query}, "last_checked_at": now,
        } for r in items])
        await db.execute(stmt.on_conflict_do_update(
            index_elements=["user_id", "topic_id", "provider", "external_id"],
            set_={"title": stmt.excluded.title, "last_checked_at": stmt.excluded.last_checked_at,
                  "duration_seconds": stmt.excluded.duration_seconds},
        ))
    return ResourceList(items=items, query=query, language=language, cached=cached is not None)
