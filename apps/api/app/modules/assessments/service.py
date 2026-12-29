"""Assessment generation and server-side grading. Answer keys and explanations are written to and read from
`question_answer_keys` only through an elevated section of the user's transaction; they never appear in a
response until the attempt is submitted."""

from __future__ import annotations

import re
import unicodedata
import uuid
from collections import Counter
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai import guard
from app.ai.prompts import QUIZ_V1, SHORT_ANSWER_GRADE_V1, untrusted_block
from app.ai.schemas import QuizDraft, ShortAnswerGrade
from app.ai.validators import generate_structured
from app.core.database import elevated
from app.core.errors import AIGenerationError, ConflictError, NotFoundError, ValidationFailed
from app.models import (
    AnswerResponse,
    Assessment,
    Document,
    Goal,
    Question,
    QuestionAnswerKey,
    QuizAttempt,
    Roadmap,
    RoadmapTopic,
)
from app.modules.engagement.review import add_missed_questions, wants_review_cards
from app.modules.mastery.service import plan_next_step, recompute_topic_mastery
from app.modules.rag.service import hits_context, retrieve
from app.schemas.assessments import (
    AssessmentGenerate,
    AssessmentOut,
    AttemptResultOut,
    MasteryUpdateOut,
    NextStepOut,
    OptionOut,
    QuestionOut,
    QuestionResultOut,
    ResponseIn,
    WeakConceptOut,
)


def redacted(assessment: Assessment, questions: list[Question]) -> AssessmentOut:
    return AssessmentOut(
        id=assessment.id, topic_id=assessment.topic_id, goal_id=assessment.goal_id, title=assessment.title,
        difficulty=assessment.difficulty, question_count=assessment.question_count, language=assessment.language,
        status=assessment.status, created_at=assessment.created_at,
        questions=[QuestionOut(id=q.id, position=q.position, type=q.type, prompt=q.prompt,
                               options=[OptionOut(id=o["id"], text=o["text"]) for o in (q.options or [])],
                               points=float(q.points)) for q in questions],
    )


async def generate_assessment(db: AsyncSession, user_id: uuid.UUID, body: AssessmentGenerate,
                              default_language: str) -> tuple[Assessment, list[Question]]:
    topic = goal = None
    if body.topic_id:
        topic = (await db.execute(select(RoadmapTopic).where(
            RoadmapTopic.id == body.topic_id, RoadmapTopic.user_id == user_id))).scalar_one_or_none()
        if topic is None:
            raise NotFoundError("The requested topic does not exist or access is denied.")
        rm = (await db.execute(select(Roadmap).where(Roadmap.id == topic.roadmap_id))).scalar_one()
        goal = (await db.execute(select(Goal).where(Goal.id == rm.goal_id))).scalar_one()
    if body.document_ids:
        owned = set((await db.execute(select(Document.id).where(
            Document.id.in_(body.document_ids), Document.user_id == user_id))).scalars().all())
        if owned != set(body.document_ids):
            raise NotFoundError("One of the selected documents does not exist or access is denied.")
    language = body.language or (goal.preferred_language if goal else default_language)

    query = f"{topic.title}. {topic.objective}" if topic else "key concepts definitions important facts"
    hits = await retrieve(db, user_id=user_id, query=query, document_ids=body.document_ids, top_k=8) \
        if body.document_ids else []
    if body.document_ids and not hits:
        raise ConflictError("The selected documents aren't ready yet.", code="DOCUMENTS_NOT_READY")
    from app.models import Profile
    from app.schemas.profile import format_learner_context

    profile = (await db.execute(select(Profile).where(Profile.id == user_id))).scalar_one_or_none()
    ctx = []
    if topic:
        ctx += [f"Topic: {topic.title}", f"Objective: {topic.objective}", f"Topic difficulty: {topic.difficulty}"]
        if goal:
            ctx.append(untrusted_block("goal_title", goal.title))
    if profile:
        ctx += format_learner_context(profile.preferences)
    ctx += [f"Requested difficulty: {body.difficulty}", f"Number of questions: {body.question_count}",
            f"Allowed question types: {', '.join(body.question_types)}"]
    # Newest first, so practising again never brings back the questions whose answers were just shown.
    same_source = (Assessment.topic_id == topic.id if topic
                   else Assessment.source_document_ids == list(body.document_ids))
    previous = (await db.execute(select(Question.prompt).join(Assessment, Assessment.id == Question.assessment_id)
                                 .where(Assessment.user_id == user_id, same_source)
                                 .order_by(Assessment.created_at.desc(), Question.position)
                                 .limit(30))).scalars().all()
    if previous:
        ctx.append("Avoid repeating these earlier questions:\n- " + "\n- ".join(p[:200] for p in previous))
    if hits:
        ctx.append("Base the questions on these excerpts from the learner's material:\n" + hits_context(hits))

    def _check(d: QuizDraft) -> None:
        if len(d.questions) != body.question_count:
            raise ValueError(f"expected exactly {body.question_count} questions, got {len(d.questions)}")
        bad = {q.type for q in d.questions} - set(body.question_types)
        if bad:
            raise ValueError(f"question types not allowed: {sorted(bad)}")

    prompt = QUIZ_V1.render(context="\n".join(ctx), language=language)
    gen = await generate_structured(
        prompt, QuizDraft, user_id=user_id, extra_validate=_check, temperature=0.5,
        context={"topic_title": topic.title if topic else "your material", "count": body.question_count,
                 "types": body.question_types},
    )
    version = 1
    if topic:
        version = ((await db.execute(select(func.max(Assessment.version)).where(
            Assessment.user_id == user_id, Assessment.topic_id == topic.id))).scalar() or 0) + 1
    a = Assessment(id=uuid.uuid4(), user_id=user_id, topic_id=topic.id if topic else None,
                   goal_id=goal.id if goal else None, version=version, title=gen.data.title,
                   difficulty=body.difficulty, question_count=len(gen.data.questions), language=language,
                   source_document_ids=list(body.document_ids), model_metadata=gen.metadata)
    db.add(a)
    await db.flush()
    questions, keys = [], []
    for i, q in enumerate(gen.data.questions, start=1):
        qid = uuid.uuid4()
        questions.append(Question(id=qid, assessment_id=a.id, user_id=user_id, position=i, type=q.type,
                                  prompt=q.prompt, options=[o.model_dump() for o in q.options],
                                  concept_tags=q.concept_tags, points=Decimal(1)))
        if q.type == "mcq":
            key: dict[str, Any] = {"option_id": q.correct_option_id}
        elif q.type == "true_false":
            key = {"value": q.correct_value}
        else:
            key = {"accepted_answers": q.accepted_answers, "rubric": q.rubric}
        keys.append(QuestionAnswerKey(question_id=qid, user_id=user_id, answer_key=key, explanation=q.explanation))
    db.add_all(questions)
    await db.flush()
    async with elevated(db):
        db.add_all(keys)
        await db.flush()
    await db.refresh(a)
    return a, questions


# ------------------------------------------------------------------------------------------------ grading
def _norm(s: str) -> str:
    s = unicodedata.normalize("NFKC", s).casefold()
    s = re.sub(r"[^\w\s]", " ", s, flags=re.UNICODE)
    return re.sub(r"\s+", " ", s).strip()


def match_short_answer(answer: str, accepted: list[str]) -> bool:
    a = _norm(answer)
    if not a:
        return False
    for acc in accepted:
        n = _norm(acc)
        if n and (a == n or (len(n) >= 3 and re.search(rf"(^|\s){re.escape(n)}(\s|$)", a))):
            return True
    return False


async def _grade_short(user_id: uuid.UUID, q: Question, key: dict, text: str, language: str
                       ) -> tuple[float, bool, str | None, dict]:
    accepted = key.get("accepted_answers") or []
    if match_short_answer(text, accepted):
        return 1.0, True, None, {"method": "exact_match"}
    if guard.scan(text):
        return 0.0, False, "This answer couldn't be graded.", {"method": "blocked"}
    if not key.get("rubric") and not accepted:
        return 0.0, False, None, {"method": "no_key"}
    ctx = "\n".join([
        f"Question: {q.prompt}",
        f"Accepted answers: {accepted}",
        f"Rubric: {key.get('rubric') or 'Match the accepted answers in meaning.'}",
        untrusted_block("learner_answer", text),
    ])
    try:
        gen = await generate_structured(SHORT_ANSWER_GRADE_V1.render(context=ctx, language=language),
                                        ShortAnswerGrade, user_id=user_id, temperature=0,
                                        context={"answer": text, "accepted_answers": accepted})
    except AIGenerationError:
        return 0.0, False, "We couldn't grade this automatically; compare with the model answer.", \
            {"method": "ai_unavailable"}
    score = round(gen.data.score, 2)
    return score, score >= 0.7, gen.data.feedback, {"method": "ai_rubric", "prompt": gen.metadata["prompt_version"]}


def _correct_answer_view(q: Question, key: dict) -> dict:
    if q.type == "short_answer":
        return {"accepted_answers": key.get("accepted_answers") or []}
    return {k: v for k, v in key.items() if k in ("option_id", "value")}


async def submit_attempt(db: AsyncSession, user_id: uuid.UUID, assessment: Assessment,
                         attempt_id: uuid.UUID | None, responses: list[ResponseIn]) -> AttemptResultOut:
    if attempt_id:
        attempt = (await db.execute(select(QuizAttempt).where(
            QuizAttempt.id == attempt_id, QuizAttempt.user_id == user_id).with_for_update())).scalar_one_or_none()
        if attempt is None or attempt.assessment_id != assessment.id:
            raise NotFoundError("The requested quiz attempt does not exist or access is denied.")
        if attempt.status != "in_progress":
            raise ConflictError("This quiz attempt was already submitted and can't be changed.",
                                code="ATTEMPT_ALREADY_SUBMITTED")
    else:
        attempt = QuizAttempt(user_id=user_id, assessment_id=assessment.id, status="in_progress")
        db.add(attempt)
        await db.flush()
        await db.refresh(attempt)

    questions = (await db.execute(select(Question).where(Question.assessment_id == assessment.id)
                                  .order_by(Question.position))).scalars().all()
    by_id = {q.id: q for q in questions}
    seen: set[uuid.UUID] = set()
    answers: dict[uuid.UUID, ResponseIn] = {}
    for r in responses:
        q = by_id.get(r.question_id)
        if q is None:
            raise ValidationFailed("A response refers to a question that isn't in this quiz.",
                                   details=[{"field": "responses.question_id", "issue": str(r.question_id)}])
        if r.question_id in seen:
            raise ValidationFailed("Each question can be answered once.",
                                   details=[{"field": "responses.question_id", "issue": "duplicate"}])
        seen.add(r.question_id)
        a = r.answer
        ok = ((q.type == "mcq" and a.option_id in {o["id"] for o in q.options})
              or (q.type == "true_false" and a.value is not None)
              or (q.type == "short_answer" and a.text is not None))
        if not ok:
            raise ValidationFailed("An answer doesn't fit its question type.",
                                   details=[{"field": f"responses[{q.position}].answer", "issue": q.type}])
        answers[q.id] = r

    async with elevated(db):
        keys = {k.question_id: k for k in (await db.execute(select(QuestionAnswerKey).where(
            QuestionAnswerKey.question_id.in_(list(by_id)), QuestionAnswerKey.user_id == user_id
        ))).scalars().all()}

    results: list[QuestionResultOut] = []
    awarded = possible = Decimal(0)
    missed: Counter[str] = Counter()
    total_tags: Counter[str] = Counter()
    missed_questions: list[tuple[Question, dict, str]] = []
    rows = []
    for q in questions:
        k = keys[q.id]
        r = answers.get(q.id)
        resp = r.answer.model_dump(exclude_none=True) if r else None
        feedback = None
        grading: dict = {}
        if r is None:
            frac, correct = 0.0, False
        elif q.type == "mcq":
            correct = r.answer.option_id == k.answer_key.get("option_id")
            frac = 1.0 if correct else 0.0
        elif q.type == "true_false":
            correct = r.answer.value == k.answer_key.get("value")
            frac = 1.0 if correct else 0.0
        else:
            frac, correct, feedback, grading = await _grade_short(user_id, q, k.answer_key, r.answer.text or "",
                                                                  assessment.language)
        pts = Decimal(q.points)
        got = (pts * Decimal(str(frac))).quantize(Decimal("0.01"))
        awarded += got
        possible += pts
        for tag in q.concept_tags or []:
            total_tags[tag] += 1
            if not correct:
                missed[tag] += 1
        if not correct:
            missed_questions.append((q, k.answer_key, k.explanation))
        rows.append(AnswerResponse(attempt_id=attempt.id, question_id=q.id, user_id=user_id,
                                   response={"answer": resp, "grading": grading} if resp else {"answer": None},
                                   is_correct=correct, score_awarded=got, feedback=feedback))
        results.append(QuestionResultOut(
            question_id=q.id, position=q.position, type=q.type, prompt=q.prompt, your_answer=resp,
            is_correct=correct, score_awarded=float(got), points=float(pts),
            correct_answer=_correct_answer_view(q, k.answer_key), explanation=k.explanation, feedback=feedback,
            concept_tags=list(q.concept_tags or []),
        ))
    db.add_all(rows)
    score = float((awarded / possible * 100).quantize(Decimal("0.01"))) if possible else 0.0
    weak = [WeakConceptOut(concept=c, missed=n, total=total_tags[c]) for c, n in missed.most_common()]
    now = datetime.now(UTC)
    attempt.status = "submitted"
    attempt.submitted_at = now
    attempt.score = Decimal(str(score))
    attempt.points_awarded = awarded
    attempt.points_possible = possible
    attempt.feedback = {"weak_concepts": [w.model_dump() for w in weak],
                        "correct_count": sum(r.is_correct for r in results)}
    await db.flush()

    review_cards = 0
    if missed_questions and await wants_review_cards(db, user_id):
        review_cards = await add_missed_questions(db, user_id, assessment, missed_questions, now)

    mastery_out = None
    next_step = None
    if assessment.topic_id:
        tm, prev = await recompute_topic_mastery(db, user_id, assessment.topic_id)
        tm.evidence = {**tm.evidence, "weak_concepts": [w.concept for w in weak]}
        await db.flush()
        mastery_out = MasteryUpdateOut(topic_id=assessment.topic_id, mastery_score=float(tm.mastery_score),
                                       band=tm.band, confidence=float(tm.confidence), previous_score=prev)
    if assessment.goal_id:
        rec = await plan_next_step(db, user_id, assessment.goal_id)
        next_step = NextStepOut.model_validate(rec)

    return AttemptResultOut(
        attempt_id=attempt.id, assessment_id=assessment.id, status=attempt.status, score=score,
        points_awarded=float(awarded), points_possible=float(possible),
        correct_count=sum(r.is_correct for r in results), question_count=len(questions),
        started_at=attempt.started_at, submitted_at=now, results=results, weak_concepts=weak,
        mastery=mastery_out, next_step=next_step, review_cards_added=review_cards,
    )


async def load_result(db: AsyncSession, user_id: uuid.UUID, attempt: QuizAttempt) -> AttemptResultOut:
    """Rebuild a submitted attempt's result from stored evidence."""
    if attempt.status != "submitted":
        raise ConflictError("Submit this attempt to see results.", code="ATTEMPT_NOT_SUBMITTED")
    questions = (await db.execute(select(Question).where(Question.assessment_id == attempt.assessment_id)
                                  .order_by(Question.position))).scalars().all()
    resp = {r.question_id: r for r in (await db.execute(select(AnswerResponse).where(
        AnswerResponse.attempt_id == attempt.id))).scalars().all()}
    async with elevated(db):
        keys = {k.question_id: k for k in (await db.execute(select(QuestionAnswerKey).where(
            QuestionAnswerKey.question_id.in_([q.id for q in questions]), QuestionAnswerKey.user_id == user_id
        ))).scalars().all()}
    results = []
    for q in questions:
        r = resp.get(q.id)
        results.append(QuestionResultOut(
            question_id=q.id, position=q.position, type=q.type, prompt=q.prompt,
            your_answer=(r.response or {}).get("answer") if r else None, is_correct=bool(r and r.is_correct),
            score_awarded=float(r.score_awarded) if r else 0.0, points=float(q.points),
            correct_answer=_correct_answer_view(q, keys[q.id].answer_key), explanation=keys[q.id].explanation,
            feedback=r.feedback if r else None, concept_tags=list(q.concept_tags or []),
        ))
    fb = attempt.feedback or {}
    return AttemptResultOut(
        attempt_id=attempt.id, assessment_id=attempt.assessment_id, status=attempt.status,
        score=float(attempt.score or 0), points_awarded=float(attempt.points_awarded or 0),
        points_possible=float(attempt.points_possible or 0), correct_count=sum(x.is_correct for x in results),
        question_count=len(questions), started_at=attempt.started_at, submitted_at=attempt.submitted_at,
        results=results, weak_concepts=[WeakConceptOut(**w) for w in fb.get("weak_concepts", [])],
        mastery=None, next_step=None,
    )
