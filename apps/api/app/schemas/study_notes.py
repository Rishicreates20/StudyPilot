from __future__ import annotations

import uuid
from typing import Literal

from pydantic import Field

from app.schemas.common import Input, Output


class StudyPointOut(Output):
    text: str
    page: int | None
    exam_likely: bool


class StudyTermOut(Output):
    term: str
    definition: str
    page: int | None


class StudyValueOut(Output):
    label: str
    value: str
    page: int | None


class StudyStepsOut(Output):
    title: str
    steps: list[str]


class StudyHookOut(Output):
    remember: str
    hook: str


class StudyQuestionOut(Output):
    """A practice question inside the notes. These are self-checks, so the answer ships with the question and
    the reader marks it instantly; graded quizzes still go through /assessments and never expose keys."""

    id: str
    level: Literal[1, 2, 3]
    prompt: str
    options: list[str]
    answer_index: int
    explanation: str
    page: int | None


class StudyNotesOut(Output):
    summary: str
    key_points: list[StudyPointOut]
    terms: list[StudyTermOut]
    values: list[StudyValueOut]
    steps: list[StudyStepsOut]
    traps: list[str]
    memory_hooks: list[StudyHookOut]
    questions: list[StudyQuestionOut]


class StudySectionOut(Output):
    id: str
    position: int
    title: str
    first_page: int | None
    last_page: int | None
    status: Literal["pending", "ready"]
    notes: StudyNotesOut | None


class StudyProgressOut(Output):
    answers: dict[str, int] = Field(description="question id -> chosen option index")
    revised: list[str] = Field(description="section ids marked as revised")


class StudyGuideOut(Output):
    document_id: uuid.UUID
    title: str
    page_unit: Literal["page", "seconds", "none"]
    sections: list[StudySectionOut]
    progress: StudyProgressOut


class StudyAnswerIn(Input):
    question_id: str = Field(min_length=1, max_length=40)
    choice: int = Field(ge=0, le=3)


class StudyRevisedIn(Input):
    section_id: str = Field(min_length=1, max_length=20)
    done: bool


class StudyProgressUpdate(Input):
    answer: StudyAnswerIn | None = None
    revised: StudyRevisedIn | None = None


class StudyMoreQuestionsIn(Input):
    count: int = Field(default=3, ge=1, le=6)
