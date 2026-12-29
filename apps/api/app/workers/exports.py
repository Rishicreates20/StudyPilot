"""Builds export documents from persisted learner records (runs in the worker, under the user's RLS context)."""

from __future__ import annotations

import re
import uuid
from typing import Any

from sqlalchemy import inspect as sa_inspect
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    Assessment,
    Document,
    Export,
    Flashcard,
    FlashcardReview,
    Goal,
    Lesson,
    Profile,
    QuizAttempt,
    Recommendation,
    Roadmap,
    RoadmapModule,
    RoadmapTopic,
    StudySession,
    TopicMastery,
)
from app.modules.history import store as history
from app.services.exporter import ExportDoc, to_csv, to_json, to_markdown, to_pdf


class ExportInputError(Exception):
    pass


def _slug(s: str) -> str:
    return re.sub(r"[^\w\-]+", "-", s, flags=re.UNICODE).strip("-")[:60] or "studypilot"


async def _resolve_roadmap(db: AsyncSession, user_id: uuid.UUID, params: dict) -> tuple[Roadmap, Goal]:
    if params.get("roadmap_id"):
        rm = (await db.execute(select(Roadmap).where(Roadmap.id == uuid.UUID(params["roadmap_id"]),
                                                     Roadmap.user_id == user_id))).scalar_one_or_none()
    elif params.get("goal_id"):
        goal = (await db.execute(select(Goal).where(Goal.id == uuid.UUID(params["goal_id"]),
                                                    Goal.user_id == user_id))).scalar_one_or_none()
        rm = None
        if goal and goal.active_roadmap_id:
            rm = (await db.execute(select(Roadmap).where(Roadmap.id == goal.active_roadmap_id))).scalar_one()
        elif goal:
            rm = (await db.execute(select(Roadmap).where(Roadmap.goal_id == goal.id)
                                   .order_by(Roadmap.version.desc()).limit(1))).scalar_one_or_none()
    else:
        rm = None
    if rm is None:
        raise ExportInputError("There's no roadmap to export yet.")
    goal = (await db.execute(select(Goal).where(Goal.id == rm.goal_id))).scalar_one()
    return rm, goal


async def _topics(db: AsyncSession, roadmap_id: uuid.UUID) -> list[tuple[RoadmapModule, list[RoadmapTopic]]]:
    mods = (await db.execute(select(RoadmapModule).where(RoadmapModule.roadmap_id == roadmap_id)
                             .order_by(RoadmapModule.position))).scalars().all()
    tops = (await db.execute(select(RoadmapTopic).where(RoadmapTopic.roadmap_id == roadmap_id)
                             .order_by(RoadmapTopic.position))).scalars().all()
    return [(m, [t for t in tops if t.module_id == m.id]) for m in mods]


async def _latest_lessons(db: AsyncSession, topic_ids: list[uuid.UUID]) -> dict[uuid.UUID, Lesson]:
    if not topic_ids:
        return {}
    rows = (await db.execute(select(Lesson).where(Lesson.topic_id.in_(topic_ids))
                             .order_by(Lesson.topic_id, (Lesson.mode == "standard").desc(),
                                       Lesson.created_at.desc()))).scalars().all()
    out: dict[uuid.UUID, Lesson] = {}
    for les in rows:
        out.setdefault(les.topic_id, les)
    return out


async def _mastery(db: AsyncSession, topic_ids: list[uuid.UUID]) -> dict[uuid.UUID, TopicMastery]:
    if not topic_ids:
        return {}
    return {m.topic_id: m for m in (await db.execute(
        select(TopicMastery).where(TopicMastery.topic_id.in_(topic_ids)))).scalars().all()}


def _lesson_blocks(doc: ExportDoc, content: dict[str, Any], brief: bool = False) -> None:
    if content.get("objectives") and not brief:
        doc.h(3, "Objectives")
        for o in content["objectives"]:
            doc.bullet(o)
    if not brief:
        for s in content.get("sections", []):
            doc.h(3, s.get("heading", ""))
            doc.p(s.get("body"))
        for ex in content.get("examples", []):
            doc.h(3, f"Example: {ex.get('title', '')}")
            doc.p(ex.get("body"))
            if ex.get("code"):
                doc.code(ex["code"])
    if content.get("key_terms"):
        doc.h(3, "Key terms")
        for t in content["key_terms"]:
            doc.bullet(f"{t.get('term')}: {t.get('definition')}")
    if content.get("common_mistakes") and not brief:
        doc.h(3, "Common mistakes")
        for m in content["common_mistakes"]:
            doc.bullet(m)
    if content.get("summary"):
        doc.h(3, "Summary")
        doc.p(content["summary"])


async def build(db: AsyncSession, export: Export) -> tuple[bytes, str, str]:
    """Returns (bytes, filename, content_type)."""
    uid, p, et, fmt = export.user_id, export.params or {}, export.export_type, export.format
    if et == "data_export":
        return to_json(await _data_export(db, uid)), "studypilot-data.json", "application/json"
    if et == "flashcards":
        cards = (await db.execute(select(Flashcard).where(Flashcard.user_id == uid)
                                  .order_by(Flashcard.deck, Flashcard.created_at))).scalars().all()
        if fmt == "csv":
            return to_csv([{"deck": c.deck, "front": c.front, "back": c.back, "due_at": c.due_at.isoformat(),
                            "interval_days": float(c.interval_days)} for c in cards]), "flashcards.csv", "text/csv"
        doc = ExportDoc("Flashcards")
        deck = None
        for c in cards:
            if c.deck != deck:
                deck = c.deck
                doc.h(1, deck)
            doc.bullet(f"{c.front} — {c.back}")
        return _render(doc, fmt, "flashcards")

    if et == "lesson_notes" and p.get("topic_id"):
        topic = (await db.execute(select(RoadmapTopic).where(RoadmapTopic.id == uuid.UUID(p["topic_id"]),
                                                             RoadmapTopic.user_id == uid))).scalar_one_or_none()
        if topic is None:
            raise ExportInputError("That topic no longer exists.")
        lessons = await _latest_lessons(db, [topic.id])
        if topic.id not in lessons:
            raise ExportInputError("Open this topic's lesson before exporting its notes.")
        doc = ExportDoc(topic.title)
        doc.meta(topic.objective)
        _lesson_blocks(doc, lessons[topic.id].content)
        return _render(doc, fmt, f"notes-{_slug(topic.title)}")

    rm, goal = await _resolve_roadmap(db, uid, p)
    groups = await _topics(db, rm.id)
    ids = [t.id for _, ts in groups for t in ts]
    mastery = await _mastery(db, ids)

    if et == "roadmap":
        doc = ExportDoc(rm.title)
        doc.meta(f"Goal: {goal.title} · Version {rm.version} · {rm.total_minutes // 60} h "
                 f"{rm.total_minutes % 60} min planned · {goal.daily_minutes} min/day")
        doc.p(rm.summary)
        titles = {t.id: t.title for _, ts in groups for t in ts}
        for m, ts in groups:
            doc.h(1, f"Module {m.position}: {m.title}")
            doc.p(m.description)
            for t in ts:
                band = mastery[t.id].band if t.id in mastery else "not-assessed"
                doc.h(3, f"{t.title} ({t.estimated_minutes} min · {t.difficulty} · {t.status} · {band})")
                doc.p(t.objective)
                if t.prerequisites:
                    doc.meta("Needs: " + ", ".join(titles.get(x, "?") for x in t.prerequisites))
                if t.milestone:
                    doc.meta(f"Milestone: {t.milestone}")
        return _render(doc, fmt, f"roadmap-{_slug(rm.title)}")

    lessons = await _latest_lessons(db, ids)
    if et == "lesson_notes":
        doc = ExportDoc(f"{rm.title}: notes")
        for m, ts in groups:
            doc.h(1, m.title)
            for t in ts:
                doc.h(2, t.title)
                if t.id in lessons:
                    _lesson_blocks(doc, lessons[t.id].content)
                else:
                    doc.meta("No lesson generated yet.")
        return _render(doc, fmt, f"notes-{_slug(rm.title)}")

    if et == "revision_sheet":
        doc = ExportDoc(f"Revision sheet: {goal.title}")
        doc.meta("Topics ordered weakest first, from your quiz results.")
        flat = [t for _, ts in groups for t in ts]
        flat.sort(key=lambda t: (float(mastery[t.id].mastery_score) if t.id in mastery else -1))
        for t in flat:
            m = mastery.get(t.id)
            score = f"{float(m.mastery_score):.0f}% · {m.band}" if m else "not assessed"
            doc.h(2, f"{t.title} ({score})")
            doc.p(t.objective)
            weak = (m.evidence or {}).get("weak_concepts") if m else None
            if weak:
                doc.meta("Review: " + ", ".join(weak))
            if t.id in lessons:
                _lesson_blocks(doc, lessons[t.id].content, brief=True)
        return _render(doc, fmt, f"revision-{_slug(goal.title)}")

    if et == "cheat_sheet":
        doc = ExportDoc(f"Cheat sheet: {goal.title}")
        for _, ts in groups:
            for t in ts:
                c = lessons[t.id].content if t.id in lessons else None
                if not c:
                    continue
                doc.h(3, t.title)
                doc.p(c.get("summary"))
                for term in c.get("key_terms", [])[:6]:
                    doc.bullet(f"{term.get('term')}: {term.get('definition')}")
        if len(doc.blocks) == 0:
            raise ExportInputError("Generate some lessons first; the cheat sheet is built from them.")
        return _render(doc, fmt, f"cheatsheet-{_slug(goal.title)}")

    raise ExportInputError(f"Unsupported export type {et}.")


def _render(doc: ExportDoc, fmt: str, stem: str) -> tuple[bytes, str, str]:
    if fmt == "markdown":
        return to_markdown(doc), f"{stem}.md", "text/markdown; charset=utf-8"
    return to_pdf(doc), f"{stem}.pdf", "application/pdf"


async def _data_export(db: AsyncSession, uid: uuid.UUID) -> dict[str, Any]:
    def rows(objs: Any, exclude: tuple[str, ...] = ()) -> list[dict]:
        out = []
        for o in objs:
            attrs = sa_inspect(o).mapper.column_attrs
            out.append({a.columns[0].name: getattr(o, a.key) for a in attrs if a.columns[0].name not in exclude})
        return out

    async def all_of(model: Any) -> list:
        return list((await db.execute(select(model).where(model.user_id == uid))).scalars().all())

    profile = (await db.execute(select(Profile).where(Profile.id == uid))).scalar_one()
    return {
        "format": "studypilot.export.v1",
        "profile": rows([profile]),
        "goals": rows(await all_of(Goal)),
        "roadmaps": rows(await all_of(Roadmap)),
        "roadmap_modules": rows(await all_of(RoadmapModule)),
        "roadmap_topics": rows(await all_of(RoadmapTopic)),
        "lessons": rows(await all_of(Lesson)),
        "study_sessions": rows(await all_of(StudySession)),
        "documents": rows(await all_of(Document), exclude=("storage_path",)),
        "assessments": rows(await all_of(Assessment)),
        "quiz_attempts": rows(await all_of(QuizAttempt)),
        "topic_mastery": rows(await all_of(TopicMastery)),
        "recommendations": rows(await all_of(Recommendation)),
        "flashcards": rows(await all_of(Flashcard)),
        "flashcard_reviews": rows(await all_of(FlashcardReview)),
        # Raises when that database is down: a retry beats a file that silently leaves questions out.
        "ai_questions": await history.export_all(uid),
    }
