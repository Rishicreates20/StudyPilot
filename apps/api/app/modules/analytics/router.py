"""Dashboard metrics. Every number is computed from persisted learner records at request time (no stored
aggregates, no placeholders); days are bucketed in the learner's own time zone."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import CurrentUser, get_current_user, get_db
from app.models import (
    Flashcard,
    FlashcardReview,
    Goal,
    Profile,
    QuizAttempt,
    Roadmap,
    RoadmapModule,
    RoadmapTopic,
    StudySession,
    TopicMastery,
)
from app.modules.common import get_owned, plan_days
from app.modules.engagement.streaks import streak_info
from app.modules.today import service as today_service
from app.schemas.misc import (
    AnalyticsOverview,
    DayActivity,
    GoalProgress,
    MasteryDistribution,
    TopicMasteryOut,
    UpNext,
)

router = APIRouter(prefix="/analytics", tags=["analytics"])

async def _distribution(db: AsyncSession, user_id: uuid.UUID, roadmap_ids: list[uuid.UUID]
                        ) -> tuple[MasteryDistribution, list[tuple[RoadmapTopic, TopicMastery | None]]]:
    if not roadmap_ids:
        return MasteryDistribution(mastered=0, competent=0, developing=0, not_assessed=0), []
    rows = (await db.execute(
        select(RoadmapTopic, TopicMastery)
        .outerjoin(TopicMastery, (TopicMastery.topic_id == RoadmapTopic.id) & (TopicMastery.user_id == user_id))
        .where(RoadmapTopic.roadmap_id.in_(roadmap_ids), RoadmapTopic.user_id == user_id)
    )).all()
    counts = {"mastered": 0, "competent": 0, "developing": 0, "not-assessed": 0}
    for _, m in rows:
        counts[m.band if m else "not-assessed"] += 1
    return MasteryDistribution(mastered=counts["mastered"], competent=counts["competent"],
                               developing=counts["developing"], not_assessed=counts["not-assessed"]), list(rows)


@router.get("/overview", response_model=AnalyticsOverview)
async def overview(user: CurrentUser = Depends(get_current_user),
                   db: AsyncSession = Depends(get_db)) -> AnalyticsOverview:
    profile = (await db.execute(select(Profile).where(Profile.id == user.id))).scalar_one()
    tz = ZoneInfo(profile.timezone)
    now = datetime.now(UTC)
    today = now.astimezone(tz).date()
    week_start_local = datetime.combine(today - timedelta(days=6), datetime.min.time(), tz)

    # Minutes per local day for the last 7 days.
    per_day = dict((await db.execute(text("""
        select (started_at at time zone :tz)::date as d, coalesce(sum(duration_seconds), 0)
        from study_sessions where user_id = :uid and started_at >= :since group by 1
    """), {"tz": profile.timezone, "uid": user.id, "since": week_start_local})).all())
    streak = await streak_info(db, user.id, profile.timezone, today, now)
    activity = streak.active_days
    week = [DayActivity(date=d, minutes=int(per_day.get(d, 0)) // 60, active=d in activity)
            for d in (today - timedelta(days=i) for i in range(6, -1, -1))]

    active_goals = (await db.execute(select(Goal).where(Goal.user_id == user.id, Goal.status == "active")
                                     .order_by(Goal.updated_at.desc()))).scalars().all()
    roadmap_ids = [g.active_roadmap_id for g in active_goals if g.active_roadmap_id]
    dist, topic_rows = await _distribution(db, user.id, roadmap_ids)

    quiz = (await db.execute(select(func.count(), func.avg(QuizAttempt.score)).where(
        QuizAttempt.user_id == user.id, QuizAttempt.status == "submitted"))).one()
    cards_due = (await db.execute(select(func.count()).select_from(Flashcard).where(
        Flashcard.user_id == user.id, Flashcard.suspended.is_(False), Flashcard.due_at <= now))).scalar_one()
    reviewed_7d = (await db.execute(select(func.count()).select_from(FlashcardReview).where(
        FlashcardReview.user_id == user.id, FlashcardReview.reviewed_at >= now - timedelta(days=7)))).scalar_one()
    any_sessions = (await db.execute(select(func.count()).select_from(StudySession).where(
        StudySession.user_id == user.id))).scalar_one()

    # Up next follows today's plan (the first lesson on it not finished yet), then the roadmap order.
    pace = await today_service.learned_pace(db, user.id, today)
    planned_ids = [r.topic_id for r in await today_service.rows_for(db, user.id, today)]
    up_next = None
    planned_row = None
    if planned_ids:
        found = {t.id: (t, mt) for t, mt in (await db.execute(
            select(RoadmapTopic, RoadmapModule.title)
            .join(RoadmapModule, RoadmapModule.id == RoadmapTopic.module_id)
            .where(RoadmapTopic.id.in_(planned_ids), RoadmapTopic.status.in_(("active", "upcoming"))))).all()}
        planned_row = next((found[i] for i in planned_ids if i in found), None)
    if planned_row is not None:  # its goal goes first
        active_goals = sorted(active_goals, key=lambda g: g.active_roadmap_id != planned_row[0].roadmap_id)
    for g in active_goals:
        if not g.active_roadmap_id:
            continue
        row = planned_row if planned_row is not None and planned_row[0].roadmap_id == g.active_roadmap_id else None
        if row is None:
            row = (await db.execute(
                select(RoadmapTopic, RoadmapModule.title)
                .join(RoadmapModule, RoadmapModule.id == RoadmapTopic.module_id)
                .where(RoadmapTopic.roadmap_id == g.active_roadmap_id, RoadmapTopic.status.in_(("active", "upcoming")))
                .order_by(RoadmapTopic.status != "active", RoadmapModule.position, RoadmapTopic.position).limit(1)
            )).first()
        if row is None:
            continue
        topic, module_title = row
        rm = (await db.execute(select(Roadmap.total_minutes).where(Roadmap.id == g.active_roadmap_id))).scalar_one()
        done_minutes = (await db.execute(select(func.coalesce(func.sum(RoadmapTopic.estimated_minutes), 0)).where(
            RoadmapTopic.roadmap_id == g.active_roadmap_id, RoadmapTopic.status == "completed"))).scalar_one()
        n_topics = (await db.execute(select(func.count()).select_from(RoadmapTopic).where(
            RoadmapTopic.roadmap_id == g.active_roadmap_id))).scalar_one()
        # A learner who takes on more lessons a day than their minutes allow finishes sooner: plan at their pace.
        daily = max(g.daily_minutes, pace.lessons_per_day * (rm // max(n_topics, 1)))
        total_days = plan_days(rm, daily)
        up_next = UpNext(goal_id=g.id, goal_title=g.title, topic_id=topic.id, topic_title=topic.title,
                         module_title=module_title, estimated_minutes=topic.estimated_minutes,
                         day_number=min(total_days, done_minutes // max(daily, 1) + 1),
                         plan_days=total_days)
        break

    return AnalyticsOverview(
        has_data=bool(any_sessions or quiz[0] or reviewed_7d or active_goals),
        active_goals=len(active_goals),
        study_minutes_today=week[-1].minutes,
        study_minutes_7d=sum(d.minutes for d in week),
        daily_goal_minutes=profile.daily_minutes,
        streak_days=streak.current,
        best_streak_days=streak.best,
        studied_today=streak.studied_today,
        week=week,
        lessons_completed=sum(1 for t, _ in topic_rows if t.status == "completed"),
        topics_total=len(topic_rows),
        quizzes_taken=quiz[0],
        average_quiz_score=round(float(quiz[1]), 1) if quiz[1] is not None else None,
        cards_due=cards_due,
        cards_reviewed_7d=reviewed_7d,
        mastery=dist,
        up_next=up_next,
        generated_at=now,
    )


@router.get("/goals/{goal_id}", response_model=GoalProgress)
async def goal_progress(goal_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                        db: AsyncSession = Depends(get_db)) -> GoalProgress:
    goal = await get_owned(db, Goal, goal_id, user.id, what="goal")
    rid = goal.active_roadmap_id
    dist, rows = await _distribution(db, user.id, [rid] if rid else [])
    studied = (await db.execute(select(func.coalesce(func.sum(StudySession.duration_seconds), 0)).where(
        StudySession.user_id == user.id, StudySession.goal_id == goal.id))).scalar_one()
    assessed = [(t, m) for t, m in rows if m and m.questions_answered > 0]
    weakest = sorted(assessed, key=lambda x: float(x[1].mastery_score))[:5]
    done = sum(1 for t, _ in rows if t.status == "completed")
    return GoalProgress(
        goal_id=goal.id, roadmap_id=rid, topics_total=len(rows), topics_completed=done,
        progress_percent=round(100 * done / len(rows)) if rows else 0,
        minutes_planned=sum(t.estimated_minutes for t, _ in rows), minutes_studied=int(studied) // 60,
        average_mastery=round(sum(float(m.mastery_score) for _, m in assessed) / len(assessed), 1)
        if assessed else None,
        mastery=dist,
        weakest_topics=[TopicMasteryOut(topic_id=t.id, topic_title=t.title, mastery_score=float(m.mastery_score),
                                        band=m.band, confidence=float(m.confidence),
                                        questions_answered=m.questions_answered, updated_at=m.updated_at)
                        for t, m in weakest],
    )
