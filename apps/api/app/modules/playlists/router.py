"""Personal learning playlists (blueprint v1.1 P2): ordered lists that mix lectures, reading, practice, topic
lessons, quizzes, revision and free-text tasks, such as "DSA Week 1" or "Class 12 Physics - Optics"."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, NotFoundError, ValidationFailed
from app.core.security import CurrentUser, get_current_user, get_db
from app.models import Goal, Playlist, PlaylistItem, Roadmap, RoadmapModule, RoadmapTopic, UserResourceSave
from app.modules.common import get_owned, screen_text
from app.modules.playlists import service
from app.modules.resources import service as resources
from app.schemas.study import (
    PlaylistCreate,
    PlaylistDetail,
    PlaylistFromModule,
    PlaylistItemCreate,
    PlaylistItemOut,
    PlaylistItemUpdate,
    PlaylistReorder,
    PlaylistSummary,
    PlaylistUpdate,
)

router = APIRouter(tags=["playlists"])


async def _check_quota(db: AsyncSession, user_id: uuid.UUID) -> None:
    n = (await db.execute(select(func.count()).select_from(Playlist).where(Playlist.user_id == user_id))).scalar_one()
    if n >= service.MAX_PLAYLISTS:
        raise ConflictError(f"You can keep up to {service.MAX_PLAYLISTS} playlists. Delete one to make another.",
                            code="PLAYLIST_LIMIT")


async def _touch(db: AsyncSession, p: Playlist) -> None:
    p.updated_at = datetime.now(UTC)
    await db.flush()


@router.get("/playlists", response_model=list[PlaylistSummary])
async def list_playlists(goal_id: uuid.UUID | None = None, user: CurrentUser = Depends(get_current_user),
                         db: AsyncSession = Depends(get_db)) -> list[PlaylistSummary]:
    stmt = select(Playlist).where(Playlist.user_id == user.id)
    if goal_id:
        stmt = stmt.where(Playlist.goal_id == goal_id)
    rows = (await db.execute(stmt.order_by(Playlist.updated_at.desc()))).scalars().all()
    return await service.summaries(db, user.id, rows)


@router.post("/playlists", response_model=PlaylistDetail, status_code=status.HTTP_201_CREATED)
async def create_playlist(body: PlaylistCreate, user: CurrentUser = Depends(get_current_user),
                          db: AsyncSession = Depends(get_db)) -> PlaylistDetail:
    await screen_text(user, "playlist", body.title, body.description)
    await _check_quota(db, user.id)
    if body.goal_id:
        await get_owned(db, Goal, body.goal_id, user.id, what="goal")
    p = Playlist(id=uuid.uuid4(), user_id=user.id, **body.model_dump())
    db.add(p)
    await db.flush()
    await db.refresh(p)
    return await service.detail(db, p)


@router.post("/playlists/from-module", response_model=PlaylistDetail, status_code=status.HTTP_201_CREATED)
async def playlist_from_module(body: PlaylistFromModule, user: CurrentUser = Depends(get_current_user),
                               db: AsyncSession = Depends(get_db)) -> PlaylistDetail:
    """Start a playlist from one roadmap module: for each topic its lesson, the resources saved against it and a
    topic check, then a revision step at the end. The learner can reorder and edit it afterwards."""
    await _check_quota(db, user.id)
    module = await get_owned(db, RoadmapModule, body.module_id, user.id, what="module")
    goal_id = (await db.execute(select(Roadmap.goal_id).where(
        Roadmap.id == module.roadmap_id, Roadmap.user_id == user.id))).scalar_one_or_none()
    topics = (await db.execute(select(RoadmapTopic).where(
        RoadmapTopic.module_id == module.id, RoadmapTopic.user_id == user.id).order_by(RoadmapTopic.position)
    )).scalars().all()
    p = Playlist(id=uuid.uuid4(), user_id=user.id, title=(body.title or module.title)[:120],
                 description=module.description[:1000] if module.description else None, goal_id=goal_id)
    db.add(p)
    await db.flush()
    saved: dict[uuid.UUID, list] = {}
    if body.include_saved_resources and topics:
        rows = (await db.execute(select(UserResourceSave.topic_id, UserResourceSave.resource_id).where(
            UserResourceSave.user_id == user.id, UserResourceSave.topic_id.in_([t.id for t in topics]))
            .order_by(UserResourceSave.saved_at))).all()
        for tid, rid in rows:
            if rid not in saved.setdefault(tid, []):
                saved[tid].append(rid)
    pos = 0
    items: list[PlaylistItem] = []

    def add(**kw: object) -> None:
        nonlocal pos
        items.append(PlaylistItem(playlist_id=p.id, user_id=user.id, position=pos, **kw))
        pos += 1

    for t in topics:
        add(kind="lesson", topic_id=t.id, title=t.title[:300], minutes=t.estimated_minutes or None)
        for rid in saved.get(t.id, [])[:5]:
            try:
                r, _ = await resources.get_resource(db, rid)
            except NotFoundError:
                continue
            add(kind="resource", resource_id=r.id, topic_id=t.id, title=r.title[:300],
                minutes=service.resource_minutes(r))
        add(kind="quiz", topic_id=t.id, title=f"Topic check: {t.title}"[:300], minutes=service.DEFAULT_MINUTES["quiz"])
    if topics:
        add(kind="revision", topic_id=topics[-1].id, title=f"Revise {module.title}"[:300],
            minutes=service.DEFAULT_MINUTES["revision"],
            note="Review your flashcards and missed questions for this module.")
    db.add_all(items[: service.MAX_ITEMS])
    await db.flush()
    await db.refresh(p)
    return await service.detail(db, p)


@router.get("/playlists/{playlist_id}", response_model=PlaylistDetail)
async def get_playlist(playlist_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                       db: AsyncSession = Depends(get_db)) -> PlaylistDetail:
    return await service.detail(db, await get_owned(db, Playlist, playlist_id, user.id, what="playlist"))


@router.patch("/playlists/{playlist_id}", response_model=PlaylistDetail)
async def update_playlist(playlist_id: uuid.UUID, body: PlaylistUpdate, user: CurrentUser = Depends(get_current_user),
                          db: AsyncSession = Depends(get_db)) -> PlaylistDetail:
    p = await get_owned(db, Playlist, playlist_id, user.id, what="playlist", lock=True)
    data = body.model_dump(exclude_unset=True)
    if "title" in data and data["title"] is None:
        raise ValidationFailed("A playlist needs a name.", details=[{"field": "title", "issue": "required"}])
    await screen_text(user, "playlist", data.get("title"), data.get("description"))
    if data.get("goal_id"):
        await get_owned(db, Goal, data["goal_id"], user.id, what="goal")
    for k, v in data.items():
        setattr(p, k, v)
    await _touch(db, p)
    await db.refresh(p)
    return await service.detail(db, p)


@router.delete("/playlists/{playlist_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_playlist(playlist_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                          db: AsyncSession = Depends(get_db)) -> Response:
    await db.delete(await get_owned(db, Playlist, playlist_id, user.id, what="playlist"))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/playlists/{playlist_id}/items", response_model=PlaylistItemOut, status_code=status.HTTP_201_CREATED)
async def add_item(playlist_id: uuid.UUID, body: PlaylistItemCreate, user: CurrentUser = Depends(get_current_user),
                   db: AsyncSession = Depends(get_db)) -> PlaylistItemOut:
    """Add a lecture/reading/practice resource, a lesson, quiz or revision step for one of your topics, or a task.
    Items go to the end; reorder with PUT /playlists/{id}/order."""
    p = await get_owned(db, Playlist, playlist_id, user.id, what="playlist", lock=True)
    await screen_text(user, "playlist", body.title, body.note)
    if await service.item_count(db, p.id) >= service.MAX_ITEMS:
        raise ConflictError(f"A playlist can hold up to {service.MAX_ITEMS} items.", code="PLAYLIST_FULL")
    title, minutes = body.title, body.minutes
    if body.kind == "resource":
        r, _ = await resources.get_resource(db, body.resource_id)  # type: ignore[arg-type]
        if body.topic_id:
            await get_owned(db, RoadmapTopic, body.topic_id, user.id, what="topic")
        title = title or r.title[:300]
        minutes = minutes or service.resource_minutes(r)
    elif body.kind != "task":
        t = await get_owned(db, RoadmapTopic, body.topic_id, user.id, what="topic")  # type: ignore[arg-type]
        prefix = {"lesson": "", "quiz": "Topic check: ", "revision": "Revise "}[body.kind]
        title = title or f"{prefix}{t.title}"[:300]
        minutes = minutes or (t.estimated_minutes if body.kind == "lesson" else service.DEFAULT_MINUTES[body.kind])
    elif body.topic_id:
        await get_owned(db, RoadmapTopic, body.topic_id, user.id, what="topic")
    it = PlaylistItem(id=uuid.uuid4(), playlist_id=p.id, user_id=user.id,
                      position=await service.next_position(db, p.id), kind=body.kind,
                      resource_id=body.resource_id if body.kind == "resource" else None, topic_id=body.topic_id,
                      title=title, note=body.note, minutes=minutes)
    db.add(it)
    await _touch(db, p)
    return next(i for i in await service.load_items(db, user.id, p.id) if i.id == it.id)


async def _owned_item(db: AsyncSession, item_id: uuid.UUID, user_id: uuid.UUID) -> tuple[PlaylistItem, Playlist]:
    row = (await db.execute(select(PlaylistItem, Playlist).join(Playlist, Playlist.id == PlaylistItem.playlist_id)
                            .where(PlaylistItem.id == item_id, PlaylistItem.user_id == user_id))).first()
    if row is None:
        raise NotFoundError("That playlist item doesn't exist.")
    return row[0], row[1]


@router.patch("/playlist-items/{item_id}", response_model=PlaylistItemOut)
async def update_item(item_id: uuid.UUID, body: PlaylistItemUpdate, user: CurrentUser = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)) -> PlaylistItemOut:
    it, p = await _owned_item(db, item_id, user.id)
    data = body.model_dump(exclude_unset=True)
    await screen_text(user, "playlist", data.get("title"), data.get("note"))
    if "title" in data:
        if not data["title"]:
            raise ValidationFailed("An item needs a title.", details=[{"field": "title", "issue": "required"}])
        it.title = data["title"]
    for k in ("note", "minutes"):
        if k in data:
            setattr(it, k, data[k])
    if "done" in data and data["done"] is not None:
        it.done_at = (it.done_at or datetime.now(UTC)) if data["done"] else None
    await _touch(db, p)
    return next(i for i in await service.load_items(db, user.id, p.id) if i.id == it.id)


@router.delete("/playlist-items/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_item(item_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)) -> Response:
    it, p = await _owned_item(db, item_id, user.id)
    await db.delete(it)
    await _touch(db, p)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/playlists/{playlist_id}/order", response_model=PlaylistDetail)
async def reorder(playlist_id: uuid.UUID, body: PlaylistReorder, user: CurrentUser = Depends(get_current_user),
                  db: AsyncSession = Depends(get_db)) -> PlaylistDetail:
    p = await get_owned(db, Playlist, playlist_id, user.id, what="playlist", lock=True)
    items = (await db.execute(select(PlaylistItem).where(
        PlaylistItem.playlist_id == p.id, PlaylistItem.user_id == user.id))).scalars().all()
    by_id = {i.id: i for i in items}
    if len(body.item_ids) != len(by_id) or set(body.item_ids) != set(by_id):
        raise ConflictError("The playlist changed since you loaded it. Refresh and try again.",
                            code="PLAYLIST_CHANGED", retryable=True)
    for pos, iid in enumerate(body.item_ids):
        by_id[iid].position = pos
    await _touch(db, p)
    await db.refresh(p)
    return await service.detail(db, p)
