from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.common import Input, LanguageCode, Output

QuestionType = Literal["mcq", "true_false", "short_answer"]


class AssessmentGenerate(Input):
    topic_id: uuid.UUID | None = None
    document_ids: list[uuid.UUID] = Field(default_factory=list, max_length=10)
    question_count: int = Field(default=3, ge=1, le=30)
    difficulty: Literal["easy", "medium", "hard", "mixed"] = "medium"
    question_types: list[QuestionType] = Field(default_factory=lambda: ["mcq"], min_length=1, max_length=3)
    language: LanguageCode | None = None

    @model_validator(mode="after")
    def _scope(self) -> AssessmentGenerate:
        if not self.topic_id and not self.document_ids:
            raise ValueError("provide topic_id or document_ids")
        return self


class OptionOut(BaseModel):
    id: str
    text: str


class QuestionOut(Output):
    """Learner-facing question. Deliberately has no correctness, key or explanation fields."""

    id: uuid.UUID
    position: int
    type: str
    prompt: str
    options: list[OptionOut]
    points: float


class AssessmentOut(Output):
    id: uuid.UUID
    topic_id: uuid.UUID | None
    goal_id: uuid.UUID | None
    title: str
    difficulty: str
    question_count: int
    language: str
    status: str
    created_at: datetime
    questions: list[QuestionOut]
    ai_generated: bool = True


class AssessmentSummaryOut(Output):
    id: uuid.UUID
    topic_id: uuid.UUID | None
    title: str
    difficulty: str
    question_count: int
    language: str
    created_at: datetime
    best_score: float | None = None
    attempts: int = 0


class AttemptStartOut(Output):
    attempt_id: uuid.UUID
    assessment_id: uuid.UUID
    started_at: datetime


class AnswerIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    option_id: str | None = Field(default=None, max_length=5)
    value: bool | None = None
    text: str | None = Field(default=None, max_length=4000)

    @model_validator(mode="after")
    def _one(self) -> AnswerIn:
        if sum(x is not None for x in (self.option_id, self.value, self.text)) != 1:
            raise ValueError("answer must have exactly one of option_id, value or text")
        return self


class ResponseIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question_id: uuid.UUID
    answer: AnswerIn


class SubmissionIn(Input):
    attempt_id: uuid.UUID | None = Field(default=None, description="From POST /attempts; created if omitted")
    responses: list[ResponseIn] = Field(max_length=50)
    submitted_at: datetime | None = None


class QuestionResultOut(BaseModel):
    question_id: uuid.UUID
    position: int
    type: str
    prompt: str
    your_answer: dict | None
    is_correct: bool
    score_awarded: float
    points: float
    correct_answer: dict
    explanation: str
    feedback: str | None
    concept_tags: list[str]


class WeakConceptOut(BaseModel):
    concept: str
    missed: int
    total: int


class MasteryUpdateOut(BaseModel):
    topic_id: uuid.UUID
    mastery_score: float
    band: str
    confidence: float
    previous_score: float | None


class NextStepOut(Output):
    id: uuid.UUID
    action: str
    reason: str
    topic_id: uuid.UUID | None
    goal_id: uuid.UUID | None
    created_at: datetime


class AttemptResultOut(BaseModel):
    attempt_id: uuid.UUID
    assessment_id: uuid.UUID
    status: str
    score: float
    points_awarded: float
    points_possible: float
    correct_count: int
    question_count: int
    started_at: datetime
    submitted_at: datetime
    results: list[QuestionResultOut]
    weak_concepts: list[WeakConceptOut]
    mastery: MasteryUpdateOut | None
    next_step: NextStepOut | None
    review_cards_added: int = Field(default=0, description="Missed questions now waiting in Review (deck "
                                                            "'Missed questions'); 0 when the learner turned this off")
