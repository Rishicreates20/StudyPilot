"""Evidence-backed topic mastery (method mastery.v1).

Inputs are graded quiz attempts for a topic. Opening or completing a lesson is never evidence.

    weight_i   = questions_i * 0.5 ** (age_days_i / HALF_LIFE_DAYS)       (recent, larger attempts count more)
    accuracy   = sum(weight_i * score_i) / sum(weight_i)                   (score_i in 0..100)
    confidence = min(1, total_questions / FULL_CONFIDENCE_QUESTIONS)
    mastery    = accuracy * confidence

So one perfect 3-question quiz gives 50 (developing); two perfect quizzes give 100 (mastered). Bands match the
frontend's MasteryBadge: >=85 mastered, 70-84 competent, 1-69 developing, 0 not-assessed.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

METHOD_VERSION = "mastery.v1"
HALF_LIFE_DAYS = 21.0
FULL_CONFIDENCE_QUESTIONS = 6


@dataclass(frozen=True, slots=True)
class AttemptEvidence:
    attempt_id: str
    score: float  # 0..100
    questions: int
    submitted_at: datetime


@dataclass(frozen=True, slots=True)
class MasteryResult:
    score: float
    band: str
    confidence: float
    questions_answered: int
    evidence: dict


def band_for(score: float | None) -> str:
    if score is None or score <= 0:
        return "not-assessed"
    if score >= 85:
        return "mastered"
    if score >= 70:
        return "competent"
    return "developing"


def compute_mastery(attempts: list[AttemptEvidence], now: datetime) -> MasteryResult:
    if not attempts:
        return MasteryResult(0.0, "not-assessed", 0.0, 0, {"method": METHOD_VERSION, "attempts": []})
    total_w = 0.0
    acc = 0.0
    total_q = 0
    rows = []
    for a in sorted(attempts, key=lambda x: x.submitted_at):
        age = max(0.0, (now - a.submitted_at).total_seconds() / 86400)
        w = max(1, a.questions) * 0.5 ** (age / HALF_LIFE_DAYS)
        total_w += w
        acc += w * max(0.0, min(100.0, a.score))
        total_q += a.questions
        rows.append({"attempt_id": a.attempt_id, "score": round(a.score, 2), "questions": a.questions,
                     "submitted_at": a.submitted_at.isoformat(), "weight": round(w, 4)})
    accuracy = acc / total_w if total_w else 0.0
    confidence = min(1.0, total_q / FULL_CONFIDENCE_QUESTIONS)
    score = round(accuracy * confidence, 2)
    # Assessed-but-all-wrong is "developing", not "not-assessed": pass `band` to MasteryBadge rather than
    # deriving it from the score on the client.
    band = band_for(score) if score > 0 else "developing"
    return MasteryResult(
        score=score, band=band, confidence=round(confidence, 3), questions_answered=total_q,
        evidence={"method": METHOD_VERSION, "accuracy": round(accuracy, 2), "half_life_days": HALF_LIFE_DAYS,
                  "full_confidence_questions": FULL_CONFIDENCE_QUESTIONS, "attempts": rows},
    )
