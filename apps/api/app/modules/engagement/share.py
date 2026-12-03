"""Shareable progress cards. A learner creates a link for one goal; anyone with the link sees a read-only card
(name optional, goal, progress, streak, mastery). Tokens are random (128 bits) and revocable."""

from __future__ import annotations

import secrets
import uuid
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import NotFoundError
from app.models import Goal, Profile, RoadmapModule, RoadmapTopic, ShareLink, StudySession, TopicMastery
from app.modules.engagement.streaks import streak_info
from app.schemas.engagement import ShareCardOut, ShareLinkOut, ShareModule
from app.schemas.misc import MasteryDistribution


def new_token() -> str:
    return secrets.token_urlsafe(16)  # 22 chars, 128 bits


def share_url(token: str) -> str:
    return f"{get_settings().public_web_base_url.rstrip('/')}/s/{token}"


def link_out(link: ShareLink) -> ShareLinkOut:
    return ShareLinkOut(id=link.id, goal_id=link.goal_id, token=link.token, show_name=link.show_name,
                        view_count=link.view_count, created_at=link.created_at, url=share_url(link.token))


async def build_card(db: AsyncSession, link: ShareLink) -> ShareCardOut:
    """Every query is scoped by the link owner's id (this runs in a service session)."""
    uid = link.user_id
    goal = (await db.execute(select(Goal).where(Goal.id == link.goal_id, Goal.user_id == uid))).scalar_one_or_none()
    profile = (await db.execute(select(Profile).where(Profile.id == uid))).scalar_one_or_none()
    if goal is None or profile is None:
        raise NotFoundError("This progress card is no longer available.")
    modules: list[ShareModule] = []
    counts = {"mastered": 0, "competent": 0, "developing": 0, "not-assessed": 0}
    done = total = 0
    if goal.active_roadmap_id:
        rows = (await db.execute(
            select(RoadmapModule.id, RoadmapModule.title, RoadmapTopic.status, TopicMastery.band)
            .join(RoadmapTopic, RoadmapTopic.module_id == RoadmapModule.id)
            .outerjoin(TopicMastery, (TopicMastery.topic_id == RoadmapTopic.id) & (TopicMastery.user_id == uid))
            .where(RoadmapModule.roadmap_id == goal.active_roadmap_id, RoadmapTopic.user_id == uid)
            .order_by(RoadmapModule.position, RoadmapTopic.position)
        )).all()
        by_mod: dict[uuid.UUID, ShareModule] = {}
        for mid, mtitle, status, band in rows:
            m = by_mod.setdefault(mid, ShareModule(title=mtitle, topics_total=0, topics_completed=0))
            m.topics_total += 1
            total += 1
            if status == "completed":
                m.topics_completed += 1
                done += 1
            counts[band or "not-assessed"] += 1
        modules = list(by_mod.values())
    studied = (await db.execute(select(func.coalesce(func.sum(StudySession.duration_seconds), 0)).where(
        StudySession.user_id == uid, StudySession.goal_id == goal.id))).scalar_one()
    now = datetime.now(UTC)
    streak = await streak_info(db, uid, profile.timezone, now.astimezone(ZoneInfo(profile.timezone)).date(), now)
    name = (profile.display_name or "").split(" ")[0] or None
    return ShareCardOut(
        learner_name=name if link.show_name else None, goal_title=goal.title,
        progress_percent=round(100 * done / total) if total else 0, topics_completed=done, topics_total=total,
        minutes_studied=int(studied) // 60, streak_days=streak.current, best_streak_days=streak.best,
        mastery=MasteryDistribution(mastered=counts["mastered"], competent=counts["competent"],
                                    developing=counts["developing"], not_assessed=counts["not-assessed"]),
        modules=modules, started_at=goal.created_at, updated_at=goal.updated_at,
    )


async def find_active(db: AsyncSession, token: str) -> ShareLink:
    link = (await db.execute(select(ShareLink).where(ShareLink.token == token, ShareLink.revoked_at.is_(None))
                             )).scalar_one_or_none()
    if link is None:
        raise NotFoundError("This progress card doesn't exist or was turned off.")
    return link


async def count_view(db: AsyncSession, link_id: uuid.UUID) -> None:
    await db.execute(update(ShareLink).where(ShareLink.id == link_id).values(view_count=ShareLink.view_count + 1))
