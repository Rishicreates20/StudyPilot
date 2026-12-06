"""Playlist reads shared by the playlists router and study-group shares. Every query is scoped by the owner's id,
so these also run safely in a service session."""

from __future__ import annotations

import uuid
from collections import Counter
from collections.abc import Sequence

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import LearningResource, Playlist, PlaylistItem, RoadmapTopic, SourceRegistry
from app.modules.resources import service as resources
from app.schemas.study import PlaylistDetail, PlaylistItemOut, PlaylistSummary

MAX_PLAYLISTS = 50
MAX_ITEMS = 200
DEFAULT_MINUTES = {"quiz": 10, "revision": 15}
_RESOURCE_CATEGORY = {"video": "lecture", "course": "lecture", "article": "reading", "textbook": "reading",
                      "practice": "practice"}


def category(kind: str, resource_type: str | None) -> str:
    if kind == "resource":
        return _RESOURCE_CATEGORY.get(resource_type or "", "reading")
    return kind


def _visible(r: LearningResource | None, s: SourceRegistry | None) -> bool:
    return r is not None and s is not None and s.enabled and r.availability_status not in ("suppressed", "blocked")


async def load_items(db: AsyncSession, user_id: uuid.UUID, playlist_id: uuid.UUID) -> list[PlaylistItemOut]:
    rows = (await db.execute(
        select(PlaylistItem, LearningResource, SourceRegistry, RoadmapTopic.status, RoadmapTopic.id)
        .outerjoin(LearningResource, LearningResource.id == PlaylistItem.resource_id)
        .outerjoin(SourceRegistry, SourceRegistry.id == LearningResource.source_id)
        .outerjoin(RoadmapTopic, (RoadmapTopic.id == PlaylistItem.topic_id) & (RoadmapTopic.user_id == user_id))
        .where(PlaylistItem.playlist_id == playlist_id, PlaylistItem.user_id == user_id)
        .order_by(PlaylistItem.position, PlaylistItem.created_at)
    )).all()
    out = []
    for it, r, s, topic_status, topic_id in rows:
        visible = _visible(r, s)
        if it.kind == "resource":
            available = visible
        elif it.kind == "task":
            available = True
        else:
            available = topic_id is not None
        out.append(PlaylistItemOut(
            id=it.id, position=it.position, kind=it.kind, category=category(it.kind, r.resource_type if r else None),
            title=it.title, note=it.note, minutes=it.minutes, done_at=it.done_at, resource_id=it.resource_id,
            topic_id=it.topic_id, topic_status=topic_status,
            resource=resources.to_card(r, s) if visible and r and s else None, available=available,
        ))
    return out


def summarise(p: Playlist, items: Sequence[PlaylistItemOut]) -> PlaylistSummary:
    return PlaylistSummary(
        id=p.id, title=p.title, description=p.description, goal_id=p.goal_id, item_count=len(items),
        done_count=sum(1 for i in items if i.done_at), total_minutes=sum(i.minutes or 0 for i in items),
        categories=dict(Counter(i.category for i in items)), created_at=p.created_at, updated_at=p.updated_at,
    )


async def detail(db: AsyncSession, p: Playlist) -> PlaylistDetail:
    items = await load_items(db, p.user_id, p.id)
    return PlaylistDetail(**summarise(p, items).model_dump(), items=items)


async def summaries(db: AsyncSession, user_id: uuid.UUID, playlists: Sequence[Playlist]) -> list[PlaylistSummary]:
    if not playlists:
        return []
    ids = [p.id for p in playlists]
    rows = (await db.execute(
        select(PlaylistItem.playlist_id, PlaylistItem.kind, LearningResource.resource_type, PlaylistItem.minutes,
               PlaylistItem.done_at)
        .outerjoin(LearningResource, LearningResource.id == PlaylistItem.resource_id)
        .where(PlaylistItem.user_id == user_id, PlaylistItem.playlist_id.in_(ids))
    )).all()
    by: dict[uuid.UUID, list[tuple[str, int | None, bool]]] = {i: [] for i in ids}
    for pid, kind, rtype, minutes, done in rows:
        by[pid].append((category(kind, rtype), minutes, done is not None))
    out = []
    for p in playlists:
        its = by[p.id]
        out.append(PlaylistSummary(
            id=p.id, title=p.title, description=p.description, goal_id=p.goal_id, item_count=len(its),
            done_count=sum(1 for _, _, d in its if d), total_minutes=sum(m or 0 for _, m, _ in its),
            categories=dict(Counter(c for c, _, _ in its)), created_at=p.created_at, updated_at=p.updated_at,
        ))
    return out


async def next_position(db: AsyncSession, playlist_id: uuid.UUID) -> int:
    cur = (await db.execute(select(func.max(PlaylistItem.position)).where(
        PlaylistItem.playlist_id == playlist_id))).scalar()
    return 0 if cur is None else cur + 1


async def item_count(db: AsyncSession, playlist_id: uuid.UUID) -> int:
    return (await db.execute(select(func.count()).select_from(PlaylistItem).where(
        PlaylistItem.playlist_id == playlist_id))).scalar_one()


def resource_minutes(r: LearningResource) -> int | None:
    return max(1, -(-r.duration_seconds // 60)) if r.duration_seconds else None
