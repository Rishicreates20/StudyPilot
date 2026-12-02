from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, status
from fastapi.responses import JSONResponse
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import CurrentUser, ai_rate_limit, get_current_user, get_db
from app.models import Assessment, Profile, Question, QuizAttempt
from app.modules.assessments.service import generate_assessment, load_result, redacted, submit_attempt
from app.modules.common import (
    IdempotencyHeader,
    get_owned,
    idempotency_lookup,
    idempotency_release,
    idempotency_store,
)
from app.schemas.assessments import (
    AssessmentGenerate,
    AssessmentOut,
    AssessmentSummaryOut,
    AttemptResultOut,
    AttemptStartOut,
    SubmissionIn,
)

router = APIRouter(tags=["assessments"])


@router.post("/assessments/generate", response_model=AssessmentOut, status_code=status.HTTP_201_CREATED,
             dependencies=[Depends(ai_rate_limit)])
async def generate(body: AssessmentGenerate, user: CurrentUser = Depends(get_current_user),
                   db: AsyncSession = Depends(get_db),
                   idempotency_key: str | None = IdempotencyHeader) -> AssessmentOut | JSONResponse:
    """Generate a quiz for a topic and/or documents. The response never contains answer keys or explanations."""
    endpoint = "assessments.generate"
    replay = await idempotency_lookup(db, user.id, endpoint, idempotency_key, body.model_dump(mode="json"))
    if replay:
        return JSONResponse(replay, status_code=201)
    lang = (await db.execute(select(Profile.preferred_language).where(Profile.id == user.id))).scalar_one()
    try:
        a, qs = await generate_assessment(db, user.id, body, lang)
    except Exception:
        await idempotency_release(user.id, endpoint, idempotency_key)
        raise
    out = redacted(a, qs)
    await idempotency_store(user.id, endpoint, idempotency_key, 201, out.model_dump(mode="json"))
    return out


@router.get("/assessments", response_model=list[AssessmentSummaryOut])
async def list_assessments(topic_id: uuid.UUID | None = None, limit: int = Query(default=20, ge=1, le=100),
                           user: CurrentUser = Depends(get_current_user),
                           db: AsyncSession = Depends(get_db)) -> list[AssessmentSummaryOut]:
    stmt = (select(Assessment, func.max(QuizAttempt.score), func.count(QuizAttempt.id))
            .outerjoin(QuizAttempt, (QuizAttempt.assessment_id == Assessment.id)
                       & (QuizAttempt.status == "submitted"))
            .where(Assessment.user_id == user.id).group_by(Assessment.id)
            .order_by(Assessment.created_at.desc()).limit(limit))
    if topic_id:
        stmt = stmt.where(Assessment.topic_id == topic_id)
    out = []
    for a, best, n in (await db.execute(stmt)).all():
        out.append(AssessmentSummaryOut(id=a.id, topic_id=a.topic_id, title=a.title, difficulty=a.difficulty,
                                        question_count=a.question_count, language=a.language,
                                        created_at=a.created_at, best_score=float(best) if best is not None else None,
                                        attempts=n))
    return out


@router.get("/assessments/{assessment_id}", response_model=AssessmentOut)
async def get_assessment(assessment_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                         db: AsyncSession = Depends(get_db)) -> AssessmentOut:
    a = await get_owned(db, Assessment, assessment_id, user.id, what="assessment")
    qs = (await db.execute(select(Question).where(Question.assessment_id == a.id).order_by(Question.position))
          ).scalars().all()
    return redacted(a, list(qs))


@router.post("/assessments/{assessment_id}/attempts", response_model=AttemptStartOut,
             status_code=status.HTTP_201_CREATED)
async def start_attempt(assessment_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                        db: AsyncSession = Depends(get_db)) -> AttemptStartOut:
    a = await get_owned(db, Assessment, assessment_id, user.id, what="assessment")
    attempt = QuizAttempt(user_id=user.id, assessment_id=a.id, status="in_progress")
    db.add(attempt)
    await db.flush()
    await db.refresh(attempt)
    return AttemptStartOut(attempt_id=attempt.id, assessment_id=a.id, started_at=attempt.started_at)


@router.post("/assessments/{assessment_id}/submit", response_model=AttemptResultOut)
async def submit(assessment_id: uuid.UUID, body: SubmissionIn, user: CurrentUser = Depends(get_current_user),
                 db: AsyncSession = Depends(get_db),
                 idempotency_key: str | None = IdempotencyHeader) -> AttemptResultOut | JSONResponse:
    """Grade server-side and lock the attempt. Returns score, per-question explanations, weak concepts, the
    updated topic mastery and the next recommended step. A submitted attempt can't be submitted again."""
    endpoint = f"assessments.submit:{assessment_id}"
    replay = await idempotency_lookup(db, user.id, endpoint, idempotency_key, body.model_dump(mode="json"))
    if replay:
        return JSONResponse(replay, status_code=200)
    a = await get_owned(db, Assessment, assessment_id, user.id, what="assessment")
    try:
        result = await submit_attempt(db, user.id, a, body.attempt_id, body.responses)
    except Exception:
        await idempotency_release(user.id, endpoint, idempotency_key)
        raise
    await idempotency_store(user.id, endpoint, idempotency_key, 200, result.model_dump(mode="json"))
    return result


@router.get("/attempts/{attempt_id}", response_model=AttemptResultOut)
async def get_attempt(attempt_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)) -> AttemptResultOut:
    attempt = await get_owned(db, QuizAttempt, attempt_id, user.id, what="attempt")
    return await load_result(db, user.id, attempt)
