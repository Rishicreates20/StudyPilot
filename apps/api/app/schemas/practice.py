from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import Field, field_validator

from app.schemas.common import Input, Output

PracticeLanguage = Literal["py", "cpp", "c"]
Verdict = Literal["AC", "WA", "TLE", "MLE", "RE", "CE", "SV", "OLE", "IE"]
MAX_SOURCE_BYTES = 64 * 1024


class PracticeSuggestion(Output):
    suggested: bool = Field(description="True when the learner's profile is about computer science")
    reason: str | None = Field(default=None, description="Why, in words the learner wrote, e.g. 'B.Tech CSE'")
    source: str | None = Field(default=None, description="The profile field those words are in")


class PracticeProblemSummary(Output):
    slug: str
    title: str
    difficulty: Literal["easy", "medium"]
    topics: list[str]
    solved: bool
    attempted: bool


class PracticeOverview(Output):
    suggestion: PracticeSuggestion
    judge_online: bool = Field(description="False while the code runner is switched off or unreachable")
    solved: int
    total: int
    problems: list[PracticeProblemSummary]


class PracticeSample(Output):
    input: str
    output: str


class PracticeLastAttempt(Output):
    language: PracticeLanguage
    source: str
    verdict: Verdict
    passed: int
    total: int
    created_at: datetime


class PracticeProblemDetail(Output):
    slug: str
    title: str
    difficulty: Literal["easy", "medium"]
    topics: list[str]
    statement: str
    input_format: str
    output_format: str
    constraints: str
    hint: str
    samples: list[PracticeSample]
    test_count: int = Field(description="Samples plus hidden tests that a submission runs on")
    starter_code: dict[str, str]
    solved: bool
    last_attempt: PracticeLastAttempt | None
    judge_online: bool


class _Code(Input):
    language: PracticeLanguage
    source: str = Field(min_length=1)

    @field_validator("source")
    @classmethod
    def _size(cls, v: str) -> str:
        if len(v.encode("utf-8")) > MAX_SOURCE_BYTES:
            raise ValueError("Your code is over 64 KB.")
        return v


class PracticeRunIn(_Code):
    custom_input: str | None = Field(default=None, max_length=100_000,
                                     description="Run on this input instead of the samples. Nothing is compared.")


class PracticeSubmitIn(_Code):
    pass


class PracticeCaseResult(Output):
    index: int
    sample: bool = Field(description="Samples show their input and output; hidden tests show only the verdict")
    verdict: Verdict
    passed: bool
    input: str | None = None
    expected: str | None = None
    stdout: str | None = None
    stderr: str | None = None
    cpu_ms: int | None = None
    memory_kb: int | None = None


class PracticeResult(Output):
    verdict: Verdict
    message: str = Field(description="One plain sentence about the result")
    passed: int
    total: int
    compile_output: str | None = None
    cases: list[PracticeCaseResult]
    solved: bool = Field(description="True when this learner has solved the problem (now or before)")
