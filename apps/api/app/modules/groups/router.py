"""Study groups and mentor sharing (blueprint v1.1 P3).

A learner creates a group and invites classmates or a mentor with an invite code. Members share a roadmap or a
playlist with the group as a read-only view, with or without their progress, and choose whether others may copy it.

Access rules (enforced here; the tables have RLS on with no policy, so PostgREST can't reach them):
- Only members can see a group, its members (display name and avatar only, never email) and its shares.
- Owner: rename, invite settings, new invite code, change roles (incl. transferring ownership), remove members,
  delete the group. Owner and mentors can see the invite code and remove any share.
- Anyone can share their own roadmap or playlist and unshare it; leaving or being removed unshares everything.
"""

from __future__ import annotations

import secrets
import uuid
from collections.abc import AsyncIterator
from typing import Any

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import service_session
from app.core.errors import ConflictError, ForbiddenError, NotFoundError, RateLimited
from app.core.redis import get_rate_limiter
from app.core.security import CurrentUser, ensure_profile, get_current_user
from app.models import (
    Goal,
    Playlist,
    PlaylistItem,
    Profile,
    Roadmap,
    RoadmapModule,
    RoadmapTopic,
    StudyGroup,
    StudyGroupMember,
    StudyGroupShare,
    Syllabus,
    TopicMastery,
)
from app.modules.common import screen_text
from app.modules.playlists import service as playlists
from app.modules.roadmaps.service import activate_roadmap, persist_roadmap
from app.schemas.study import (
    CopyResult,
    GroupCreate,
    GroupDetail,
    GroupJoin,
    GroupMemberOut,
    GroupPermissions,
    GroupShareCreate,
    GroupShareOut,
    GroupShareView,
    GroupSummary,
    GroupUpdate,
    MemberUpdate,
    SharedModule,
    SharedPlaylist,
    SharedPlaylistItem,
    SharedRoadmap,
    SharedTopic,
)

router = APIRouter(tags=["groups"])

MAX_GROUPS_PER_USER = 20
MAX_MEMBERS = 50
MAX_SHARES_PER_GROUP = 100
_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O or 1/I


async def group_db(user: CurrentUser = Depends(get_current_user)) -> AsyncIterator[AsyncSession]:
    """Group data spans learners, so it uses a service session; every query below checks membership itself."""
    await ensure_profile(user)
    async with service_session() as session:
        yield session


def _code() -> str:
    return "".join(secrets.choice(_ALPHABET) for _ in range(8))


def _perms(role: str) -> GroupPermissions:
    return GroupPermissions(manage=role == "owner", invite=role in ("owner", "mentor"),
                            moderate=role in ("owner", "mentor"))


def _name(p: Profile | None) -> str:
    return ((p.display_name or "").strip() if p else "") or "StudyPilot learner"


async def _membership(db: AsyncSession, group_id: uuid.UUID, user_id: uuid.UUID,
                      *, lock: bool = False) -> tuple[StudyGroup, StudyGroupMember]:
    stmt = (select(StudyGroup, StudyGroupMember)
            .join(StudyGroupMember, StudyGroupMember.group_id == StudyGroup.id)
            .where(StudyGroup.id == group_id, StudyGroupMember.user_id == user_id))
    if lock:
        stmt = stmt.with_for_update(of=StudyGroup)
    row = (await db.execute(stmt)).first()
    if row is None:
        raise NotFoundError("That group doesn't exist or you're not a member.")
    return row[0], row[1]


def _require(cond: bool, message: str) -> None:
    if not cond:
        raise ForbiddenError(message)


async def _counts(db: AsyncSession, ids: list[uuid.UUID]) -> tuple[dict[uuid.UUID, int], dict[uuid.UUID, int]]:
    if not ids:
        return {}, {}
    members = dict((await db.execute(select(StudyGroupMember.group_id, func.count()).where(
        StudyGroupMember.group_id.in_(ids)).group_by(StudyGroupMember.group_id))).all())
    shares = dict((await db.execute(select(StudyGroupShare.group_id, func.count()).where(
        StudyGroupShare.group_id.in_(ids)).group_by(StudyGroupShare.group_id))).all())
    return members, shares


def _summary(g: StudyGroup, role: str, members: int, shares: int) -> GroupSummary:
    return GroupSummary(id=g.id, name=g.name, description=g.description, role=role, member_count=members,
                        share_count=shares, invite_code=g.invite_code if _perms(role).invite else None,
                        invites_open=g.invites_open, created_at=g.created_at)


ShareInfo = tuple[str, int | None, int]


async def _share_titles(db: AsyncSession, shares: list[StudyGroupShare]) -> dict[uuid.UUID, ShareInfo]:
    """share id -> (title, progress percent or None, item/topic count). Scoped by each sharer's id."""
    out: dict[uuid.UUID, ShareInfo] = {}
    for sh in shares:
        if sh.kind == "roadmap":
            goal = (await db.execute(select(Goal).where(Goal.id == sh.goal_id, Goal.user_id == sh.user_id))
                    ).scalar_one_or_none()
            if goal is None:
                continue
            total = done = 0
            if goal.active_roadmap_id:
                total, done = (await db.execute(select(
                    func.count(), func.count().filter(RoadmapTopic.status == "completed")).where(
                    RoadmapTopic.roadmap_id == goal.active_roadmap_id, RoadmapTopic.user_id == sh.user_id))).one()
            pct = (round(100 * done / total) if total else 0) if sh.show_progress else None
            out[sh.id] = (goal.title, pct, total)
        else:
            p = (await db.execute(select(Playlist).where(Playlist.id == sh.playlist_id,
                                                         Playlist.user_id == sh.user_id))).scalar_one_or_none()
            if p is None:
                continue
            total, done = (await db.execute(select(
                func.count(), func.count().filter(PlaylistItem.done_at.is_not(None))).where(
                PlaylistItem.playlist_id == p.id, PlaylistItem.user_id == sh.user_id))).one()
            pct = (round(100 * done / total) if total else 0) if sh.show_progress else None
            out[sh.id] = (p.title, pct, total)
    return out


async def _shares_out(db: AsyncSession, shares: list[StudyGroupShare], me: uuid.UUID, role: str
                      ) -> list[GroupShareOut]:
    titles = await _share_titles(db, shares)
    names = {p.id: p for p in (await db.execute(select(Profile).where(
        Profile.id.in_({s.user_id for s in shares} or {uuid.uuid4()})))).scalars()}
    return [GroupShareOut(
        id=s.id, group_id=s.group_id, kind=s.kind, title=titles[s.id][0], sharer_id=s.user_id,
        sharer_name=_name(names.get(s.user_id)), note=s.note, show_progress=s.show_progress, allow_copy=s.allow_copy,
        progress_percent=titles[s.id][1], item_count=titles[s.id][2], created_at=s.created_at,
        can_remove=s.user_id == me or _perms(role).moderate, is_yours=s.user_id == me,
    ) for s in shares if s.id in titles]


async def _detail(db: AsyncSession, g: StudyGroup, me: uuid.UUID, role: str) -> GroupDetail:
    members = (await db.execute(select(StudyGroupMember, Profile).join(Profile, Profile.id == StudyGroupMember.user_id)
                                .where(StudyGroupMember.group_id == g.id).order_by(StudyGroupMember.joined_at)
                                )).all()
    rank = {"owner": 0, "mentor": 1, "member": 2}
    member_out = sorted([GroupMemberOut(user_id=m.user_id, name=_name(p), avatar=p.avatar, role=m.role,
                                        joined_at=m.joined_at, is_you=m.user_id == me) for m, p in members],
                        key=lambda x: (rank[x.role], x.joined_at))
    shares = list((await db.execute(select(StudyGroupShare).where(StudyGroupShare.group_id == g.id)
                                    .order_by(StudyGroupShare.created_at.desc()))).scalars())
    shares_out = await _shares_out(db, shares, me, role)
    return GroupDetail(**_summary(g, role, len(member_out), len(shares_out)).model_dump(), permissions=_perms(role),
                       members=member_out, shares=shares_out)


async def _check_group_quota(db: AsyncSession, user_id: uuid.UUID) -> None:
    n = (await db.execute(select(func.count()).select_from(StudyGroupMember).where(
        StudyGroupMember.user_id == user_id))).scalar_one()
    if n >= MAX_GROUPS_PER_USER:
        raise ConflictError(f"You can be in up to {MAX_GROUPS_PER_USER} groups. Leave one to join another.",
                            code="GROUP_LIMIT")


# ------------------------------------------------------------------------------------------------ groups
@router.get("/groups", response_model=list[GroupSummary])
async def list_groups(user: CurrentUser = Depends(get_current_user),
                      db: AsyncSession = Depends(group_db)) -> list[GroupSummary]:
    rows = (await db.execute(select(StudyGroup, StudyGroupMember.role)
                             .join(StudyGroupMember, StudyGroupMember.group_id == StudyGroup.id)
                             .where(StudyGroupMember.user_id == user.id)
                             .order_by(StudyGroup.updated_at.desc()))).all()
    members, shares = await _counts(db, [g.id for g, _ in rows])
    return [_summary(g, role, members.get(g.id, 0), shares.get(g.id, 0)) for g, role in rows]


@router.post("/groups", response_model=GroupDetail, status_code=status.HTTP_201_CREATED)
async def create_group(body: GroupCreate, user: CurrentUser = Depends(get_current_user),
                       db: AsyncSession = Depends(group_db)) -> GroupDetail:
    await screen_text(user, "group", body.name, body.description)
    await _check_group_quota(db, user.id)
    g = StudyGroup(id=uuid.uuid4(), owner_id=user.id, name=body.name, description=body.description,
                   invite_code=_code())
    db.add(g)
    await db.flush()
    db.add(StudyGroupMember(group_id=g.id, user_id=user.id, role="owner"))
    await db.flush()
    await db.refresh(g)
    return await _detail(db, g, user.id, "owner")


@router.post("/groups/join", response_model=GroupDetail)
async def join_group(body: GroupJoin, user: CurrentUser = Depends(get_current_user),
                     db: AsyncSession = Depends(group_db)) -> GroupDetail:
    """Join with an invite code. Joining a group you're already in just returns it."""
    allowed, retry_after = await get_rate_limiter().hit(f"rl:groupjoin:{user.id}", 10, 60)
    if not allowed:
        raise RateLimited(headers={"Retry-After": str(retry_after)})
    code = body.code.strip().upper().replace("-", "").replace(" ", "")
    g = (await db.execute(select(StudyGroup).where(StudyGroup.invite_code == code).with_for_update())
         ).scalar_one_or_none()
    if g is None or not g.invites_open:
        raise NotFoundError("That invite code isn't valid. Check it with the person who invited you.",
                            code="INVITE_INVALID")
    mine = (await db.execute(select(StudyGroupMember).where(
        StudyGroupMember.group_id == g.id, StudyGroupMember.user_id == user.id))).scalar_one_or_none()
    if mine:
        return await _detail(db, g, user.id, mine.role)
    await _check_group_quota(db, user.id)
    n = (await db.execute(select(func.count()).select_from(StudyGroupMember).where(
        StudyGroupMember.group_id == g.id))).scalar_one()
    if n >= MAX_MEMBERS:
        raise ConflictError(f"This group is full ({MAX_MEMBERS} members).", code="GROUP_FULL")
    db.add(StudyGroupMember(group_id=g.id, user_id=user.id, role="member"))
    await db.flush()
    return await _detail(db, g, user.id, "member")


@router.get("/groups/{group_id}", response_model=GroupDetail)
async def get_group(group_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                    db: AsyncSession = Depends(group_db)) -> GroupDetail:
    g, m = await _membership(db, group_id, user.id)
    return await _detail(db, g, user.id, m.role)


@router.patch("/groups/{group_id}", response_model=GroupDetail)
async def update_group(group_id: uuid.UUID, body: GroupUpdate, user: CurrentUser = Depends(get_current_user),
                       db: AsyncSession = Depends(group_db)) -> GroupDetail:
    g, m = await _membership(db, group_id, user.id, lock=True)
    _require(m.role == "owner", "Only the group owner can change the group.")
    data = body.model_dump(exclude_unset=True)
    await screen_text(user, "group", data.get("name"), data.get("description"))
    if data.get("name"):
        g.name = data["name"]
    if "description" in data:
        g.description = data["description"]
    if data.get("invites_open") is not None:
        g.invites_open = data["invites_open"]
    if data.get("new_invite_code"):
        g.invite_code = _code()
    await db.flush()
    await db.refresh(g)
    return await _detail(db, g, user.id, m.role)


@router.delete("/groups/{group_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_group(group_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                       db: AsyncSession = Depends(group_db)) -> Response:
    g, m = await _membership(db, group_id, user.id, lock=True)
    _require(m.role == "owner", "Only the group owner can delete the group.")
    await db.delete(g)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/groups/{group_id}/leave", status_code=status.HTTP_204_NO_CONTENT)
async def leave_group(group_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                      db: AsyncSession = Depends(group_db)) -> Response:
    """Leave a group. Everything you shared with it is unshared."""
    g, m = await _membership(db, group_id, user.id, lock=True)
    if m.role == "owner":
        raise ConflictError("Make someone else the owner first, or delete the group.", code="OWNER_CANNOT_LEAVE")
    await _remove_member(db, g.id, user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


async def _remove_member(db: AsyncSession, group_id: uuid.UUID, user_id: uuid.UUID) -> None:
    await db.execute(delete(StudyGroupShare).where(StudyGroupShare.group_id == group_id,
                                                   StudyGroupShare.user_id == user_id))
    await db.execute(delete(StudyGroupMember).where(StudyGroupMember.group_id == group_id,
                                                    StudyGroupMember.user_id == user_id))


@router.patch("/groups/{group_id}/members/{member_id}", response_model=GroupDetail)
async def update_member(group_id: uuid.UUID, member_id: uuid.UUID, body: MemberUpdate,
                        user: CurrentUser = Depends(get_current_user),
                        db: AsyncSession = Depends(group_db)) -> GroupDetail:
    g, m = await _membership(db, group_id, user.id, lock=True)
    _require(m.role == "owner", "Only the group owner can change roles.")
    target = (await db.execute(select(StudyGroupMember).where(
        StudyGroupMember.group_id == g.id, StudyGroupMember.user_id == member_id))).scalar_one_or_none()
    if target is None:
        raise NotFoundError("That person isn't in this group.")
    if target.user_id == user.id:
        raise ConflictError("Give ownership to someone else instead.", code="OWNER_ROLE")
    if body.role == "owner":
        m.role = "mentor"
        await db.flush()
        target.role = "owner"
        g.owner_id = target.user_id
    else:
        target.role = body.role
    await db.flush()
    return await _detail(db, g, user.id, m.role)


@router.delete("/groups/{group_id}/members/{member_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_member(group_id: uuid.UUID, member_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                        db: AsyncSession = Depends(group_db)) -> Response:
    """Owner only. Removes the member and everything they shared with the group."""
    g, m = await _membership(db, group_id, user.id, lock=True)
    _require(m.role == "owner", "Only the group owner can remove members.")
    if member_id == user.id:
        raise ConflictError("You can't remove yourself. Delete the group or transfer it.", code="OWNER_ROLE")
    await _remove_member(db, g.id, member_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ------------------------------------------------------------------------------------------------ shares
@router.post("/groups/{group_id}/shares", response_model=GroupShareOut, status_code=status.HTTP_201_CREATED)
async def share_with_group(group_id: uuid.UUID, body: GroupShareCreate, user: CurrentUser = Depends(get_current_user),
                           db: AsyncSession = Depends(group_db)) -> GroupShareOut:
    """Share one of your roadmaps (by goal) or playlists. Sharing the same thing again updates its settings."""
    g, m = await _membership(db, group_id, user.id, lock=True)
    await screen_text(user, "group_share", body.note)
    if body.kind == "roadmap":
        goal = (await db.execute(select(Goal).where(Goal.id == body.goal_id, Goal.user_id == user.id))
                ).scalar_one_or_none()
        if goal is None:
            raise NotFoundError("That goal doesn't exist.")
        if goal.active_roadmap_id is None:
            raise ConflictError("Make a roadmap for this goal before sharing it.", code="NO_ROADMAP")
        existing = StudyGroupShare.goal_id == goal.id
    else:
        p = (await db.execute(select(Playlist).where(Playlist.id == body.playlist_id, Playlist.user_id == user.id))
             ).scalar_one_or_none()
        if p is None:
            raise NotFoundError("That playlist doesn't exist.")
        existing = StudyGroupShare.playlist_id == p.id
    sh = (await db.execute(select(StudyGroupShare).where(StudyGroupShare.group_id == g.id, existing))
          ).scalar_one_or_none()
    if sh is not None and sh.user_id != user.id:
        raise ConflictError("This is already shared.", code="ALREADY_SHARED")
    if sh is None:
        n = (await db.execute(select(func.count()).select_from(StudyGroupShare).where(
            StudyGroupShare.group_id == g.id))).scalar_one()
        if n >= MAX_SHARES_PER_GROUP:
            raise ConflictError("This group has too many shares. Remove some first.", code="SHARE_LIMIT")
        sh = StudyGroupShare(id=uuid.uuid4(), group_id=g.id, user_id=user.id, kind=body.kind, goal_id=body.goal_id,
                             playlist_id=body.playlist_id)
        db.add(sh)
    sh.show_progress, sh.allow_copy, sh.note = body.show_progress, body.allow_copy, body.note
    await db.flush()
    await db.refresh(sh)
    return (await _shares_out(db, [sh], user.id, m.role))[0]


async def _visible_share(db: AsyncSession, share_id: uuid.UUID, user_id: uuid.UUID
                         ) -> tuple[StudyGroupShare, StudyGroupMember]:
    row = (await db.execute(select(StudyGroupShare, StudyGroupMember)
                            .join(StudyGroupMember, StudyGroupMember.group_id == StudyGroupShare.group_id)
                            .where(StudyGroupShare.id == share_id, StudyGroupMember.user_id == user_id))).first()
    if row is None:
        raise NotFoundError("That share doesn't exist or was removed.")
    return row[0], row[1]


@router.delete("/group-shares/{share_id}", status_code=status.HTTP_204_NO_CONTENT)
async def unshare(share_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                  db: AsyncSession = Depends(group_db)) -> Response:
    sh, m = await _visible_share(db, share_id, user.id)
    _require(sh.user_id == user.id or _perms(m.role).moderate,
             "Only the person who shared this, a mentor or the owner can remove it.")
    await db.delete(sh)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


async def _shared_roadmap(db: AsyncSession, sh: StudyGroupShare
                          ) -> tuple[Goal, Roadmap, list[tuple[RoadmapModule, list[Any]]]]:
    goal = (await db.execute(select(Goal).where(Goal.id == sh.goal_id, Goal.user_id == sh.user_id))
            ).scalar_one_or_none()
    rm = None
    if goal and goal.active_roadmap_id:
        rm = (await db.execute(select(Roadmap).where(Roadmap.id == goal.active_roadmap_id,
                                                     Roadmap.user_id == sh.user_id))).scalar_one_or_none()
    if goal is None or rm is None:
        raise NotFoundError("This roadmap isn't available any more.")
    mods = (await db.execute(select(RoadmapModule).where(RoadmapModule.roadmap_id == rm.id,
                                                         RoadmapModule.user_id == sh.user_id)
                             .order_by(RoadmapModule.position))).scalars().all()
    rows = (await db.execute(select(RoadmapTopic, TopicMastery.band)
                             .outerjoin(TopicMastery, (TopicMastery.topic_id == RoadmapTopic.id)
                                        & (TopicMastery.user_id == sh.user_id))
                             .where(RoadmapTopic.roadmap_id == rm.id, RoadmapTopic.user_id == sh.user_id)
                             .order_by(RoadmapTopic.position))).all()
    by_mod: dict[uuid.UUID, list[Any]] = {}
    for t, band in rows:
        by_mod.setdefault(t.module_id, []).append((t, band))
    return goal, rm, [(mo, by_mod.get(mo.id, [])) for mo in mods]


@router.get("/group-shares/{share_id}", response_model=GroupShareView)
async def view_share(share_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                     db: AsyncSession = Depends(group_db)) -> GroupShareView:
    """A read-only view of a shared roadmap or playlist. Progress is included only if the sharer allowed it."""
    sh, m = await _visible_share(db, share_id, user.id)
    out = (await _shares_out(db, [sh], user.id, m.role))
    if not out:
        raise NotFoundError("This share isn't available any more.")
    if sh.kind == "roadmap":
        goal, rm, mods = await _shared_roadmap(db, sh)
        prog = sh.show_progress
        return GroupShareView(share=out[0], roadmap=SharedRoadmap(
            goal_title=goal.title, exam_target=goal.exam_target, title=rm.title, summary=rm.summary,
            total_minutes=rm.total_minutes,
            modules=[SharedModule(title=mo.title, description=mo.description, topics=[
                SharedTopic(title=t.title, objective=t.objective, estimated_minutes=t.estimated_minutes,
                            status=t.status if prog else None, band=(band or "not-assessed") if prog else None)
                for t, band in ts]) for mo, ts in mods]))
    p = (await db.execute(select(Playlist).where(Playlist.id == sh.playlist_id, Playlist.user_id == sh.user_id))
         ).scalar_one()
    items = await playlists.load_items(db, sh.user_id, p.id)
    return GroupShareView(share=out[0], playlist=SharedPlaylist(
        title=p.title, description=p.description,
        items=[SharedPlaylistItem(position=i.position, category=i.category, title=i.title, note=i.note,
                                  minutes=i.minutes, done=(i.done_at is not None) if sh.show_progress else None,
                                  resource=i.resource) for i in items]))


@router.post("/group-shares/{share_id}/copy", response_model=CopyResult, status_code=status.HTTP_201_CREATED)
async def copy_share(share_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                     db: AsyncSession = Depends(group_db)) -> CopyResult:
    """Make your own copy: a playlist becomes one of your playlists (steps on the sharer's topics become tasks);
    a roadmap becomes a new goal of yours with the same plan and none of the sharer's progress."""
    sh, _ = await _visible_share(db, share_id, user.id)
    if not sh.allow_copy and sh.user_id != user.id:
        raise ForbiddenError("The person who shared this didn't allow copies.")
    if sh.kind == "playlist":
        n = (await db.execute(select(func.count()).select_from(Playlist).where(Playlist.user_id == user.id))
             ).scalar_one()
        if n >= playlists.MAX_PLAYLISTS:
            raise ConflictError(f"You can keep up to {playlists.MAX_PLAYLISTS} playlists.", code="PLAYLIST_LIMIT")
        src = (await db.execute(select(Playlist).where(Playlist.id == sh.playlist_id, Playlist.user_id == sh.user_id))
               ).scalar_one()
        items = await playlists.load_items(db, sh.user_id, src.id)
        new = Playlist(id=uuid.uuid4(), user_id=user.id, title=src.title, description=src.description)
        db.add(new)
        await db.flush()
        rows = []
        for pos, it in enumerate(items):
            if it.kind == "resource" and it.resource is not None:
                rows.append(PlaylistItem(playlist_id=new.id, user_id=user.id, position=pos, kind="resource",
                                         resource_id=it.resource_id, title=it.title, note=it.note, minutes=it.minutes))
            elif it.kind == "task" or it.kind in ("lesson", "quiz", "revision"):
                rows.append(PlaylistItem(playlist_id=new.id, user_id=user.id, position=pos, kind="task",
                                         title=it.title, note=it.note, minutes=it.minutes))
        db.add_all(rows)
        await db.flush()
        return CopyResult(kind="playlist", playlist_id=new.id)

    goal, rm, mods = await _shared_roadmap(db, sh)
    me = (await db.execute(select(Profile).where(Profile.id == user.id))).scalar_one()
    syllabus_id = None
    if goal.syllabus_id:
        syllabus_id = (await db.execute(select(Syllabus.id).where(
            Syllabus.id == goal.syllabus_id, Syllabus.user_id.is_(None)))).scalar_one_or_none()
    new_goal = Goal(id=uuid.uuid4(), user_id=user.id, title=goal.title, description=goal.description,
                    target_outcome=goal.target_outcome, current_level=goal.current_level,
                    exam_target=goal.exam_target, daily_minutes=me.daily_minutes,
                    preferred_language=goal.preferred_language, include_practice=goal.include_practice,
                    syllabus_id=syllabus_id)
    db.add(new_goal)
    await db.flush()
    modules = [{"title": mo.title, "description": mo.description, "topics": [
        {"key": str(t.id), "title": t.title, "objective": t.objective, "difficulty": t.difficulty,
         "estimated_minutes": t.estimated_minutes, "milestone": t.milestone,
         "prerequisites": [str(p) for p in (t.prerequisites or [])]} for t, _ in ts]} for mo, ts in mods]
    keys = {t["key"] for m_ in modules for t in m_["topics"]}
    for m_ in modules:
        for t in m_["topics"]:
            t["prerequisites"] = [p for p in t["prerequisites"] if p in keys]
    roadmap = await persist_roadmap(db, user_id=user.id, goal=new_goal, title=rm.title, summary=rm.summary,
                                    modules=[m_ for m_ in modules if m_["topics"]], origin="shared_copy",
                                    metadata={"copied_from_share": str(sh.id)})
    await activate_roadmap(db, roadmap)
    return CopyResult(kind="roadmap", goal_id=new_goal.id, roadmap_id=roadmap.id)

