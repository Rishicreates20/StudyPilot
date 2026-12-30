"""Strict schemas for model output. Every generated payload is validated here before it is persisted; anything
unexpected (extra fields, bad enums, broken references, cycles) is rejected and triggers a bounded repair."""

from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

_KEY = re.compile(r"^[a-z0-9][a-z0-9_\-]{0,40}$")


class _Out(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


# ---------------------------------------------------------------- roadmap.v1
class RoadmapTopicDraft(_Out):
    key: str = Field(description="short unique slug, e.g. 'big-o'")
    title: str = Field(min_length=2, max_length=160)
    objective: str = Field(min_length=2, max_length=400)
    difficulty: Literal["easy", "medium", "hard"] = "medium"
    estimated_minutes: int = Field(ge=5, le=600)
    prerequisites: list[str] = Field(default_factory=list, max_length=10)
    milestone: str | None = Field(default=None, max_length=200)

    @field_validator("key")
    @classmethod
    def _key(cls, v: str) -> str:
        v = v.lower()
        if not _KEY.match(v):
            raise ValueError("key must be a lowercase slug")
        return v


class RoadmapModuleDraft(_Out):
    title: str = Field(min_length=2, max_length=160)
    description: str | None = Field(default=None, max_length=600)
    topics: list[RoadmapTopicDraft] = Field(min_length=1, max_length=15)


class RoadmapDraft(_Out):
    title: str = Field(min_length=2, max_length=200)
    summary: str | None = Field(default=None, max_length=1000)
    modules: list[RoadmapModuleDraft] = Field(min_length=1, max_length=12)

    @model_validator(mode="after")
    def _graph(self) -> RoadmapDraft:
        validate_topic_graph(
            [(t.key, list(t.prerequisites)) for m in self.modules for t in m.topics]
        )
        return self


def validate_topic_graph(topics: list[tuple[str, list[str]]]) -> None:
    """Unique keys, prerequisites reference earlier-or-existing topics, no self references, no cycles."""
    keys = [k for k, _ in topics]
    if len(set(keys)) != len(keys):
        dupes = sorted({k for k in keys if keys.count(k) > 1})
        raise ValueError(f"duplicate topic keys: {dupes}")
    known = set(keys)
    graph: dict[str, list[str]] = {}
    for key, prereqs in topics:
        for p in prereqs:
            if p == key:
                raise ValueError(f"topic '{key}' lists itself as a prerequisite")
            if p not in known:
                raise ValueError(f"topic '{key}' has unknown prerequisite '{p}'")
        graph[key] = list(dict.fromkeys(prereqs))
    # Kahn's algorithm for cycle detection.
    indeg = {k: 0 for k in graph}
    for k, ps in graph.items():
        indeg[k] = len(ps)
    dependents: dict[str, list[str]] = {k: [] for k in graph}
    for k, ps in graph.items():
        for p in ps:
            dependents[p].append(k)
    queue = [k for k, d in indeg.items() if d == 0]
    seen = 0
    while queue:
        node = queue.pop()
        seen += 1
        for nxt in dependents[node]:
            indeg[nxt] -= 1
            if indeg[nxt] == 0:
                queue.append(nxt)
    if seen != len(graph):
        cyclic = sorted(k for k, d in indeg.items() if d > 0)
        raise ValueError(f"prerequisite cycle between topics: {cyclic}")


# ---------------------------------------------------------------- lesson.v1
class LessonSection(_Out):
    heading: str = Field(min_length=1, max_length=200)
    body: str = Field(min_length=1, max_length=8000)


class LessonTerm(_Out):
    term: str = Field(min_length=1, max_length=120)
    definition: str = Field(min_length=1, max_length=600)


class LessonExample(_Out):
    title: str = Field(min_length=1, max_length=200)
    body: str = Field(min_length=1, max_length=4000)
    code: str | None = Field(default=None, max_length=4000)
    code_language: str | None = Field(default=None, max_length=30)


class QuickCheck(_Out):
    question: str = Field(min_length=1, max_length=500)
    answer: str = Field(min_length=1, max_length=1000)


class LessonCitation(_Out):
    chunk_id: str
    note: str | None = Field(default=None, max_length=300)


class LessonContent(_Out):
    title: str = Field(min_length=1, max_length=200)
    objectives: list[str] = Field(min_length=1, max_length=8)
    sections: list[LessonSection] = Field(min_length=1, max_length=12)
    key_terms: list[LessonTerm] = Field(default_factory=list, max_length=20)
    examples: list[LessonExample] = Field(default_factory=list, max_length=8)
    common_mistakes: list[str] = Field(default_factory=list, max_length=10)
    summary: str = Field(min_length=1, max_length=2000)
    quick_check: list[QuickCheck] = Field(default_factory=list, max_length=5)
    citations: list[LessonCitation] = Field(default_factory=list, max_length=20)


# ---------------------------------------------------------------- quiz.v1
class QuizOptionDraft(_Out):
    id: Literal["a", "b", "c", "d", "e"]
    text: str = Field(min_length=1, max_length=500)


class QuizQuestionDraft(_Out):
    type: Literal["mcq", "true_false", "short_answer"]
    prompt: str = Field(min_length=3, max_length=1500)
    options: list[QuizOptionDraft] = Field(default_factory=list, max_length=5)
    correct_option_id: Literal["a", "b", "c", "d", "e"] | None = None
    correct_value: bool | None = None
    accepted_answers: list[str] = Field(default_factory=list, max_length=10)
    rubric: str | None = Field(default=None, max_length=1500)
    explanation: str = Field(min_length=3, max_length=2000)
    concept_tags: list[str] = Field(default_factory=list, max_length=6)

    @model_validator(mode="after")
    def _keys(self) -> QuizQuestionDraft:
        if self.type == "mcq":
            ids = [o.id for o in self.options]
            if len(ids) < 2 or len(set(ids)) != len(ids):
                raise ValueError("mcq needs 2-5 options with unique ids")
            if len({o.text.casefold() for o in self.options}) != len(self.options):
                raise ValueError("mcq options must be distinct")
            if self.correct_option_id not in ids:
                raise ValueError("mcq correct_option_id must match one option id")
        elif self.type == "true_false":
            if self.correct_value is None:
                raise ValueError("true_false needs correct_value")
            self.options = []
        else:
            if not self.accepted_answers and not self.rubric:
                raise ValueError("short_answer needs accepted_answers or a rubric")
            self.options = []
        self.concept_tags = [t.strip().lower()[:60] for t in self.concept_tags if t.strip()]
        return self


class QuizDraft(_Out):
    title: str = Field(min_length=1, max_length=200)
    questions: list[QuizQuestionDraft] = Field(min_length=1, max_length=50)


# ---------------------------------------------------------------- short_answer_grade.v1
class ShortAnswerGrade(_Out):
    score: float = Field(ge=0, le=1, description="fraction of full credit")
    is_correct: bool
    feedback: str = Field(max_length=800)


# ---------------------------------------------------------------- rag_answer.v1
class RagCitationDraft(_Out):
    chunk_id: str
    quote: str | None = Field(default=None, max_length=400)


class RagAnswerDraft(_Out):
    answer: str = Field(min_length=1, max_length=6000)
    grounded: bool
    citations: list[RagCitationDraft] = Field(default_factory=list, max_length=12)
    general_explanation: str | None = Field(default=None, max_length=3000)
    coverage_note: str | None = Field(default=None, max_length=600)
    follow_up_questions: list[str] = Field(default_factory=list, max_length=3)
    # Used only when the task's WEB SEARCH or PAST QUESTIONS rules are supplied; the server ignores them otherwise.
    web_queries: list[str] = Field(default_factory=list, max_length=3)
    web_refs: list[str] = Field(default_factory=list, max_length=15)
    past_question_refs: list[str] = Field(default_factory=list, max_length=30)


# ---------------------------------------------------------------- flashcards.v1
class FlashcardDraft(_Out):
    front: str = Field(min_length=1, max_length=500)
    back: str = Field(min_length=1, max_length=1500)


class FlashcardSetDraft(_Out):
    cards: list[FlashcardDraft] = Field(max_length=40)  # empty when the learner already has a card for everything


# ---------------------------------------------------------------- study_section.v1 / study_questions.v1
class StudyPointDraft(_Out):
    text: str = Field(min_length=2, max_length=500)
    page: int | None = Field(default=None, ge=1, le=100000)
    exam_likely: bool = False


class StudyTermDraft(_Out):
    term: str = Field(min_length=1, max_length=120)
    definition: str = Field(min_length=2, max_length=500)
    page: int | None = Field(default=None, ge=1, le=100000)


class StudyValueDraft(_Out):
    label: str = Field(min_length=1, max_length=200)
    value: str = Field(min_length=1, max_length=200)
    page: int | None = Field(default=None, ge=1, le=100000)


class StudyStepsDraft(_Out):
    title: str = Field(min_length=1, max_length=160)
    steps: list[str] = Field(min_length=2, max_length=14)


class StudyHookDraft(_Out):
    remember: str = Field(min_length=1, max_length=160, description="what the hook helps remember")
    hook: str = Field(min_length=2, max_length=300)


class StudyQuestionDraft(_Out):
    level: Literal[1, 2, 3] = Field(description="1 recall, 2 applied, 3 tricky or multi-step")
    prompt: str = Field(min_length=3, max_length=600)
    options: list[str] = Field(min_length=4, max_length=4)
    answer_index: int = Field(ge=0, le=3)
    explanation: str = Field(min_length=3, max_length=600)
    page: int | None = Field(default=None, ge=1, le=100000)

    @model_validator(mode="after")
    def _distinct(self) -> StudyQuestionDraft:
        if any(not o.strip() for o in self.options):
            raise ValueError("options must not be empty")
        if len({o.strip().casefold() for o in self.options}) != 4:
            raise ValueError("the 4 options must be distinct")
        return self


class StudySectionDraft(_Out):
    title: str = Field(min_length=2, max_length=160)
    summary: str = Field(min_length=10, max_length=900)
    key_points: list[StudyPointDraft] = Field(min_length=2, max_length=12)
    terms: list[StudyTermDraft] = Field(default_factory=list, max_length=10)
    values: list[StudyValueDraft] = Field(default_factory=list, max_length=15)
    steps: list[StudyStepsDraft] = Field(default_factory=list, max_length=3)
    traps: list[str] = Field(default_factory=list, max_length=5)
    memory_hooks: list[StudyHookDraft] = Field(default_factory=list, max_length=3)
    questions: list[StudyQuestionDraft] = Field(min_length=3, max_length=3)

    @field_validator("traps")
    @classmethod
    def _traps(cls, v: list[str]) -> list[str]:
        return [t.strip()[:400] for t in v if t and t.strip()]


class StudyQuestionSetDraft(_Out):
    questions: list[StudyQuestionDraft] = Field(min_length=1, max_length=6)
