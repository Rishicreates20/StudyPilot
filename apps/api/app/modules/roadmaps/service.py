from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.prompts import ROADMAP_V1, untrusted_block
from app.ai.schemas import RoadmapDraft, validate_topic_graph
from app.ai.validators import generate_structured
from app.core.errors import ConflictError, NotFoundError, ValidationFailed
from app.models import (
    Document,
    DocumentChunk,
    Goal,
    Profile,
    Roadmap,
    RoadmapModule,
    RoadmapTopic,
    TopicMastery,
)
from app.modules.common import get_owned, plan_days
from app.schemas.roadmaps import GenerationInfo, ModuleOut, RoadmapEdit, RoadmapOut, TopicOut


async def load_roadmap_out(db: AsyncSession, roadmap: Roadmap, daily_minutes: int | None = None) -> RoadmapOut:
    modules = (await db.execute(
        select(RoadmapModule).where(RoadmapModule.roadmap_id == roadmap.id).order_by(RoadmapModule.position)
    )).scalars().all()
    topics = (await db.execute(
        select(RoadmapTopic).where(RoadmapTopic.roadmap_id == roadmap.id).order_by(RoadmapTopic.position)
    )).scalars().all()
    mastery = {m.topic_id: m for m in (await db.execute(
        select(TopicMastery).where(TopicMastery.topic_id.in_([t.id for t in topics]))
    )).scalars().all()} if topics else {}
    if daily_minutes is None:
        daily_minutes = (await db.execute(select(Goal.daily_minutes).where(Goal.id == roadmap.goal_id))).scalar_one()
    by_module: dict[uuid.UUID, list[TopicOut]] = {}
    done = 0
    for t in topics:
        m = mastery.get(t.id)
        done += t.status == "completed"
        by_module.setdefault(t.module_id, []).append(TopicOut.model_validate({
            **{k: getattr(t, k) for k in TopicOut.model_fields if k not in ("mastery_score", "mastery_band")},
            "mastery_score": float(m.mastery_score) if m else None,
            "mastery_band": m.band if m else "not-assessed",
        }))
    meta = roadmap.model_metadata or {}
    return RoadmapOut(
        id=roadmap.id, goal_id=roadmap.goal_id, version=roadmap.version, status=roadmap.status,
        title=roadmap.title, summary=roadmap.summary, total_minutes=roadmap.total_minutes,
        plan_days=plan_days(roadmap.total_minutes, daily_minutes),
        progress_percent=round(100 * done / len(topics)) if topics else 0,
        generated_at=roadmap.generated_at, activated_at=roadmap.activated_at,
        generation=GenerationInfo(origin=roadmap.origin, provider=meta.get("provider"), model=meta.get("model"),
                                  prompt_version=meta.get("prompt_version"),
                                  schema_version=meta.get("schema_version")),
        modules=[ModuleOut(id=m.id, title=m.title, description=m.description, position=m.position,
                           estimated_minutes=m.estimated_minutes, topics=by_module.get(m.id, []))
                 for m in modules],
    )


async def _next_version(db: AsyncSession, goal_id: uuid.UUID) -> int:
    # Serialise version allocation per goal.
    await db.execute(select(Goal.id).where(Goal.id == goal_id).with_for_update())
    current = (await db.execute(select(func.max(Roadmap.version)).where(Roadmap.goal_id == goal_id))).scalar()
    return (current or 0) + 1


async def persist_roadmap(
    db: AsyncSession, *, user_id: uuid.UUID, goal: Goal, title: str, summary: str | None,
    modules: list[dict[str, Any]], origin: str, metadata: dict[str, Any], parent_id: uuid.UUID | None = None,
    carry_over: dict[str, uuid.UUID] | None = None,
) -> Roadmap:
    """modules: [{title, description, topics: [{key, title, objective, difficulty, estimated_minutes,
    prerequisites: [keys], milestone}]}]. Keys are mapped to application-assigned UUIDs here."""
    validate_topic_graph([(t["key"], t["prerequisites"]) for m in modules for t in m["topics"]])
    version = await _next_version(db, goal.id)
    total = sum(t["estimated_minutes"] for m in modules for t in m["topics"])
    roadmap = Roadmap(id=uuid.uuid4(), goal_id=goal.id, user_id=user_id, version=version, status="draft",
                      title=title, summary=summary, total_minutes=total, origin=origin,
                      parent_roadmap_id=parent_id, model_metadata=metadata)
    db.add(roadmap)
    key_to_id = {t["key"]: uuid.uuid4() for m in modules for t in m["topics"]}
    pos = 0
    module_rows, topic_rows = [], []
    for mi, m in enumerate(modules, start=1):
        mod = RoadmapModule(id=uuid.uuid4(), roadmap_id=roadmap.id, user_id=user_id, title=m["title"],
                            description=m.get("description"), position=mi,
                            estimated_minutes=sum(t["estimated_minutes"] for t in m["topics"]))
        module_rows.append(mod)
        for ti, t in enumerate(m["topics"], start=1):
            pos += 1
            topic_rows.append(RoadmapTopic(
                id=key_to_id[t["key"]], module_id=mod.id, roadmap_id=roadmap.id, user_id=user_id,
                title=t["title"], objective=t.get("objective", ""), difficulty=t.get("difficulty", "medium"),
                position=ti, estimated_minutes=t["estimated_minutes"],
                prerequisites=[key_to_id[p] for p in dict.fromkeys(t["prerequisites"])],
                milestone=t.get("milestone"),
            ))
    await db.flush()
    db.add_all(module_rows)
    await db.flush()
    db.add_all(topic_rows)
    await db.flush()

    if carry_over:
        # User edit: keep progress, mastery and lessons for topics that survived the edit.
        pairs = [(old, key_to_id[k]) for k, old in carry_over.items() if k in key_to_id]
        for old_id, new_id in pairs:
            await db.execute(text("""
                update roadmap_topics n set status = o.status, started_at = o.started_at,
                       completed_at = o.completed_at
                from roadmap_topics o where o.id = :old and n.id = :new and o.user_id = :uid"""),
                {"old": old_id, "new": new_id, "uid": user_id})
            await db.execute(text("""
                insert into topic_mastery (user_id, topic_id, mastery_score, band, confidence, questions_answered,
                                           evidence, method_version)
                select user_id, :new, mastery_score, band, confidence, questions_answered,
                       evidence || jsonb_build_object('carried_from_topic', cast(:old_s as text)), method_version
                from topic_mastery where topic_id = :old and user_id = :uid
                on conflict (user_id, topic_id) do nothing"""),
                {"old": old_id, "new": new_id, "old_s": str(old_id), "uid": user_id})
            await db.execute(text("""
                insert into lessons (topic_id, user_id, version, mode, language, content, source_document_ids,
                                     model_metadata, created_at)
                select :new, user_id, version, mode, language, content, source_document_ids,
                       model_metadata || jsonb_build_object('copied_from_topic', cast(:old_s as text)), created_at
                from lessons where topic_id = :old and user_id = :uid"""),
                {"old": old_id, "new": new_id, "old_s": str(old_id), "uid": user_id})
    return roadmap


async def activate_roadmap(db: AsyncSession, roadmap: Roadmap) -> Roadmap:
    if roadmap.status == "active":
        return roadmap
    goal = (await db.execute(select(Goal).where(Goal.id == roadmap.goal_id).with_for_update())).scalar_one()
    await db.execute(update(Roadmap).where(Roadmap.goal_id == goal.id, Roadmap.status == "active")
                     .values(status="archived"))
    await db.flush()
    roadmap.status = "active"
    roadmap.activated_at = datetime.now(UTC)
    goal.active_roadmap_id = roadmap.id
    if goal.status in ("archived", "completed"):
        goal.status = "active"
    await db.flush()
    # Make the first not-completed topic the active one so "Up next" has something to show.
    has_active = (await db.execute(select(func.count()).select_from(RoadmapTopic).where(
        RoadmapTopic.roadmap_id == roadmap.id, RoadmapTopic.status == "active"))).scalar_one()
    if not has_active:
        first = (await db.execute(
            select(RoadmapTopic).join(RoadmapModule, RoadmapModule.id == RoadmapTopic.module_id)
            .where(RoadmapTopic.roadmap_id == roadmap.id, RoadmapTopic.status == "upcoming")
            .order_by(RoadmapModule.position, RoadmapTopic.position).limit(1)
        )).scalar_one_or_none()
        if first:
            first.status = "active"
            first.started_at = datetime.now(UTC)
    await db.flush()
    return roadmap


async def edit_roadmap(db: AsyncSession, user_id: uuid.UUID, roadmap: Roadmap, body: RoadmapEdit) -> Roadmap:
    existing_ids = set((await db.execute(
        select(RoadmapTopic.id).where(RoadmapTopic.roadmap_id == roadmap.id))).scalars().all())
    modules: list[dict[str, Any]] = []
    carry: dict[str, uuid.UUID] = {}
    new_keys: set[str] = set()
    for m in body.modules:
        topics = []
        for t in m.topics:
            if t.id is not None:
                if t.id not in existing_ids:
                    raise ValidationFailed("A topic in the edit doesn't belong to this roadmap.",
                                           details=[{"field": "modules.topics.id", "issue": str(t.id)}])
                key = str(t.id)
                carry[key] = t.id
            else:
                if not t.key:
                    raise ValidationFailed("New topics need a `key` so other topics can reference them.",
                                           details=[{"field": "modules.topics.key", "issue": "missing"}])
                key = f"new:{t.key}"
                new_keys.add(t.key)
            topics.append({**t.model_dump(exclude={"id", "key"}), "key": key})
        modules.append({"title": m.title, "description": m.description, "topics": topics})
    # Prerequisites may name existing topic ids or new-topic keys.
    for m in modules:
        for t in m["topics"]:
            t["prerequisites"] = [p if p in carry else f"new:{p}" if p in new_keys else p
                                  for p in t["prerequisites"]]
    try:
        validate_topic_graph([(t["key"], t["prerequisites"]) for m in modules for t in m["topics"]])
    except ValueError as exc:
        raise ValidationFailed(str(exc), code="ROADMAP_INVALID") from exc
    goal = await get_owned(db, Goal, roadmap.goal_id, user_id, what="goal")
    return await persist_roadmap(
        db, user_id=user_id, goal=goal, title=body.title, summary=body.summary, modules=modules,
        origin="user_edit", metadata={"edited_from_version": roadmap.version}, parent_id=roadmap.id,
        carry_over=carry,
    )


NOTES_CHAR_BUDGET = 16000  # what the roadmap prompt sees from the learner's notes, across all selected sources
NOTES_SAMPLE_CHUNKS = 24


async def notes_digest(db: AsyncSession, doc: Document, budget: int) -> str:
    """A compact view of a whole source for planning: chunks sampled evenly from start to end (so a 200-page PDF
    shapes the plan by all its chapters, not just the first few pages), each trimmed to share the budget."""
    rows = (await db.execute(
        select(DocumentChunk.chunk_index, DocumentChunk.page_number, DocumentChunk.section, DocumentChunk.content)
        .where(DocumentChunk.document_id == doc.id).order_by(DocumentChunk.chunk_index)
    )).all()
    if not rows:
        return ""
    if len(rows) > NOTES_SAMPLE_CHUNKS:
        last, k = len(rows) - 1, NOTES_SAMPLE_CHUNKS - 1
        rows = [rows[round(i * last / k)] for i in range(NOTES_SAMPLE_CHUNKS)]  # first and last always included
    per = max(300, budget // len(rows))
    out = []
    for r in rows:
        head = " · ".join(x for x in (f"p.{r.page_number}" if r.page_number else None, r.section) if x)
        text = r.content.strip()
        out.append((f"[{head}] " if head else "") + (text if len(text) <= per else text[:per].rsplit(" ", 1)[0] + " …"))
    return "\n\n".join(out)[:budget]


async def generate_for_goal(db: AsyncSession, *, user_id: uuid.UUID, goal_id: uuid.UUID,
                            instructions: str | None, document_ids: list[uuid.UUID]) -> Roadmap:
    """Runs inside the worker with a user-scoped (RLS) session."""
    goal = await get_owned(db, Goal, goal_id, user_id, what="goal")
    if goal.status == "archived":
        raise ConflictError("Unarchive this goal before generating a roadmap.", code="GOAL_ARCHIVED")
    profile = (await db.execute(select(Profile).where(Profile.id == user_id))).scalar_one()
    from app.schemas.profile import format_learner_context

    parts = [
        f"Learner level: {goal.current_level} (profile: {profile.learning_level})",
        f"Daily study time: {goal.daily_minutes} minutes",
        f"Target date: {goal.target_date.isoformat() if goal.target_date else 'not set'}",
        f"Today: {datetime.now(UTC).date().isoformat()}",
        f"Include practice: {'yes' if goal.include_practice else 'no'}",
        *format_learner_context(profile.preferences),
        untrusted_block("goal_title", goal.title),
    ]
    if goal.target_outcome:
        parts.append(untrusted_block("target_outcome", goal.target_outcome))
    if goal.exam_target:
        parts.append(untrusted_block("exam_or_certification", goal.exam_target))
    if goal.description:
        parts.append(untrusted_block("goal_description", goal.description))
    if goal.syllabus_id:
        from app.modules.syllabus.router import outline_for_prompt

        outline = await outline_for_prompt(db, goal.syllabus_id, user_id)
        if outline:
            parts.append("Cover every unit of this syllabus, in a sensible order, and name topics after its units.")
            parts.append(untrusted_block("syllabus_outline", outline[1], title=outline[0]))
    if instructions:
        parts.append(untrusted_block("learner_notes", instructions))
    if document_ids:
        docs = (await db.execute(select(Document).where(
            Document.id.in_(document_ids), Document.user_id == user_id, Document.status.in_(("ready", "partial"))
        ))).scalars().all()
        if len(docs) != len(set(document_ids)):
            raise NotFoundError("One of the selected documents is missing or still processing.")
        budget = max(4000, NOTES_CHAR_BUDGET // len(docs))
        for d in docs:
            parts.append(untrusted_block("syllabus_or_notes", await notes_digest(db, d, budget), title=d.title))
    prompt = ROADMAP_V1.render(context="\n".join(parts), language=goal.preferred_language)
    gen = await generate_structured(prompt, RoadmapDraft, user_id=user_id,
                                    context={"title": goal.title, "daily_minutes": goal.daily_minutes})
    draft = gen.data
    modules = [{"title": m.title, "description": m.description,
                "topics": [t.model_dump() for t in m.topics]} for m in draft.modules]
    return await persist_roadmap(db, user_id=user_id, goal=goal, title=draft.title, summary=draft.summary,
                                 modules=modules, origin="generated", metadata=gen.metadata)
