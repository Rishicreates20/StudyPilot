"""Mastery persistence and the adaptive next-step planner. Every recommendation is derived from stored
evidence (mastery rows, topic progress, due flashcards) and persisted with that evidence so it is explainable."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    Assessment,
    Flashcard,
    Goal,
    Lesson,
    QuizAttempt,
    Recommendation,
    Roadmap,
    RoadmapModule,
    RoadmapTopic,
    TopicMastery,
)
from app.services.mastery import METHOD_VERSION, AttemptEvidence, compute_mastery

REVISE_BELOW = 70.0
CARDS_DUE_THRESHOLD = 10


async def recompute_topic_mastery(db: AsyncSession, user_id: uuid.UUID, topic_id: uuid.UUID
                                  ) -> tuple[TopicMastery, float | None]:
    rows = (await db.execute(
        select(QuizAttempt.id, QuizAttempt.score, QuizAttempt.submitted_at, Assessment.question_count)
        .join(Assessment, Assessment.id == QuizAttempt.assessment_id)
        .where(QuizAttempt.user_id == user_id, QuizAttempt.status == "submitted", Assessment.topic_id == topic_id)
    )).all()
    now = datetime.now(UTC)
    result = compute_mastery(
        [AttemptEvidence(str(r.id), float(r.score or 0), int(r.question_count), r.submitted_at) for r in rows], now
    )
    existing = (await db.execute(select(TopicMastery).where(
        TopicMastery.user_id == user_id, TopicMastery.topic_id == topic_id).with_for_update())).scalar_one_or_none()
    previous = float(existing.mastery_score) if existing else None
    if existing is None:
        existing = TopicMastery(user_id=user_id, topic_id=topic_id, method_version=METHOD_VERSION, band="not-assessed")
        db.add(existing)
    existing.mastery_score = result.score
    existing.band = result.band
    existing.confidence = result.confidence
    existing.questions_answered = result.questions_answered
    existing.evidence = result.evidence
    existing.method_version = METHOD_VERSION
    existing.updated_at = now
    await db.flush()
    return existing, previous


async def plan_next_step(db: AsyncSession, user_id: uuid.UUID, goal_id: uuid.UUID) -> Recommendation:
    goal = (await db.execute(select(Goal).where(Goal.id == goal_id, Goal.user_id == user_id))).scalar_one()
    action, reason, topic_id, evidence = await _decide(db, user_id, goal)

    # Supersede older pending recommendations for this goal; reuse an identical pending one.
    pending = (await db.execute(select(Recommendation).where(
        Recommendation.user_id == user_id, Recommendation.goal_id == goal_id, Recommendation.status == "pending"
    ))).scalars().all()
    for p in pending:
        if p.action == action and p.topic_id == topic_id:
            p.reason, p.evidence = reason, evidence
            await db.flush()
            return p
    if pending:
        await db.execute(update(Recommendation).where(Recommendation.id.in_([p.id for p in pending]))
                         .values(status="superseded"))
    rec = Recommendation(user_id=user_id, goal_id=goal_id, topic_id=topic_id, action=action, reason=reason,
                         evidence=evidence, status="pending")
    db.add(rec)
    await db.flush()
    await db.refresh(rec)
    return rec


async def _decide(db: AsyncSession, user_id: uuid.UUID, goal: Goal
                  ) -> tuple[str, str, uuid.UUID | None, dict]:
    if not goal.active_roadmap_id:
        has_any = (await db.execute(select(func.count()).select_from(Roadmap).where(
            Roadmap.goal_id == goal.id))).scalar_one()
        return ("generate_roadmap",
                "Review and start your roadmap." if has_any else "Build a roadmap for this goal to get started.",
                None, {"roadmaps": has_any})

    topics = (await db.execute(
        select(RoadmapTopic).join(RoadmapModule, RoadmapModule.id == RoadmapTopic.module_id)
        .where(RoadmapTopic.roadmap_id == goal.active_roadmap_id)
        .order_by(RoadmapModule.position, RoadmapTopic.position)
    )).scalars().all()
    mastery = {m.topic_id: m for m in (await db.execute(select(TopicMastery).where(
        TopicMastery.user_id == user_id, TopicMastery.topic_id.in_([t.id for t in topics])))).scalars().all()}

    # 1. Weakest assessed topic below the competence threshold among topics already studied.
    weak = [(float(mastery[t.id].mastery_score), t) for t in topics
            if t.id in mastery and t.status != "upcoming" and float(mastery[t.id].mastery_score) < REVISE_BELOW
            and mastery[t.id].questions_answered > 0]
    if weak:
        score, t = min(weak, key=lambda x: x[0])
        weak_concepts = mastery[t.id].evidence.get("weak_concepts", [])
        return ("revise_topic", f"Review “{t.title}”: your mastery is {score:.0f}%, below the 70% competence "
                                "line.", t.id,
                {"mastery_score": score, "threshold": REVISE_BELOW, "weak_concepts": weak_concepts})

    # 2. A large flashcard backlog.
    due = (await db.execute(select(func.count()).select_from(Flashcard).where(
        Flashcard.user_id == user_id, Flashcard.suspended.is_(False), Flashcard.due_at <= datetime.now(UTC)
    ))).scalar_one()
    if due >= CARDS_DUE_THRESHOLD:
        return ("review_flashcards", f"You have {due} flashcards due. Clearing them keeps what you learned.",
                None, {"cards_due": due})

    # 3. Current topic: studied (lesson exists) but never assessed -> take the quiz; otherwise continue.
    current = next((t for t in topics if t.status == "active"), None)
    if current:
        lessons = (await db.execute(select(func.count()).select_from(Lesson).where(
            Lesson.topic_id == current.id))).scalar_one()
        assessed = current.id in mastery and mastery[current.id].questions_answered > 0
        if lessons and not assessed:
            return ("take_quiz", f"Check your understanding of “{current.title}” with a short quiz.", current.id,
                    {"lessons": lessons, "assessed": False})
        if not assessed or float(mastery[current.id].mastery_score) < REVISE_BELOW:
            return ("continue_topic", f"Continue “{current.title}”.", current.id, {"lessons": lessons})

    # 4. Next topic whose prerequisites are completed or competent.
    done = {t.id for t in topics if t.status == "completed" or
            (t.id in mastery and float(mastery[t.id].mastery_score) >= REVISE_BELOW)}
    for t in topics:
        if t.status == "completed" or t.id == (current.id if current else None):
            continue
        missing = [p for p in t.prerequisites if p not in done]
        if not missing:
            return ("start_topic", f"Ready for the next topic: “{t.title}”.", t.id,
                    {"prerequisites_met": [str(p) for p in t.prerequisites]})
    if current:
        return ("continue_topic", f"Continue “{current.title}”.", current.id, {})
    if topics and all(t.status == "completed" for t in topics):
        return ("goal_complete", "You've completed every topic in this roadmap.", None,
                {"topics": len(topics)})
    first_blocked = next((t for t in topics if t.status != "completed"), None)
    return ("start_topic", f"Start “{first_blocked.title}”." if first_blocked else "Keep going.",
            first_blocked.id if first_blocked else None, {})
