"""Coding practice: problems judged for real by the Code+ judge, suggested to learners with a CS-related profile."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import NotFoundError
from app.core.security import CurrentUser, get_current_user, get_db, rate_limit
from app.models import PracticeAttempt, Profile
from app.modules.practice import eligibility
from app.modules.practice.problems import BY_SLUG, PROBLEMS, Case, Problem, all_cases, sample_cases, starter_code
from app.schemas.practice import (
    PracticeCaseResult,
    PracticeLastAttempt,
    PracticeOverview,
    PracticeProblemDetail,
    PracticeProblemSummary,
    PracticeResult,
    PracticeRunIn,
    PracticeSample,
    PracticeSubmitIn,
    PracticeSuggestion,
)
from app.services import judge

router = APIRouter(prefix="/practice", tags=["practice"])
run_rate_limit = rate_limit("practice", lambda s: s.practice_runs_per_minute)

_MESSAGES = {
    "AC": "All tests passed.",
    "WA": "Wrong answer on {where}.",
    "TLE": "Too slow on {where}: it ran past the time limit.",
    "MLE": "Used more memory than allowed on {where}.",
    "RE": "Your program crashed on {where}.",
    "CE": "Your code didn't compile.",
    "SV": "Your program tried something the sandbox doesn't allow, on {where}.",
    "OLE": "Your program printed far too much output on {where}.",
    "IE": "The code runner hit an internal error. Try again.",
}


def _require_enabled() -> None:
    """While PRACTICE_ENABLED is off the section doesn't exist yet: every route but /suggestion answers 404."""
    if not get_settings().practice_enabled:
        raise NotFoundError("Coding practice isn't available yet.", code="PRACTICE_OFF")


_RUN_DEPS = [Depends(_require_enabled), Depends(run_rate_limit)]


def _problem(slug: str) -> Problem:
    p = BY_SLUG.get(slug)
    if p is None:
        raise NotFoundError("That practice problem doesn't exist.", details=[{"field": "slug", "issue": "not found"}])
    return p


async def _suggestion(db: AsyncSession, user: CurrentUser) -> PracticeSuggestion:
    if not get_settings().practice_enabled:
        return PracticeSuggestion(suggested=False, reason=None, source=None)
    row = (await db.execute(select(Profile.class_label, Profile.preferences).where(Profile.id == user.id))).one()
    e = eligibility.check(row.class_label, row.preferences)
    return PracticeSuggestion(suggested=e.suggested, reason=e.matched, source=e.source)


async def _solved_slugs(db: AsyncSession, user: CurrentUser) -> tuple[set[str], set[str]]:
    rows = (await db.execute(
        select(PracticeAttempt.problem_slug, func.bool_or(PracticeAttempt.verdict == "AC"))
        .where(PracticeAttempt.user_id == user.id).group_by(PracticeAttempt.problem_slug)
    )).all()
    return {slug for slug, ok in rows if ok}, {slug for slug, _ in rows}


@router.get("/suggestion", response_model=PracticeSuggestion)
async def get_suggestion(user: CurrentUser = Depends(get_current_user),
                         db: AsyncSession = Depends(get_db)) -> PracticeSuggestion:
    """Whether to suggest coding practice to this learner. Cheap: reads the profile only."""
    return await _suggestion(db, user)


@router.get("", response_model=PracticeOverview, dependencies=[Depends(_require_enabled)])
async def list_problems(user: CurrentUser = Depends(get_current_user),
                        db: AsyncSession = Depends(get_db)) -> PracticeOverview:
    solved, attempted = await _solved_slugs(db, user)
    return PracticeOverview(
        suggestion=await _suggestion(db, user),
        judge_online=await judge.online(),
        solved=len(solved & BY_SLUG.keys()),
        total=len(PROBLEMS),
        problems=[PracticeProblemSummary(slug=p.slug, title=p.title, difficulty=p.difficulty, topics=list(p.topics),
                                         solved=p.slug in solved, attempted=p.slug in attempted) for p in PROBLEMS],
    )


@router.get("/{slug}", response_model=PracticeProblemDetail, dependencies=[Depends(_require_enabled)])
async def get_problem(slug: str, user: CurrentUser = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)) -> PracticeProblemDetail:
    p = _problem(slug)
    last = (await db.execute(
        select(PracticeAttempt).where(PracticeAttempt.user_id == user.id, PracticeAttempt.problem_slug == slug)
        .order_by(PracticeAttempt.created_at.desc()).limit(1)
    )).scalar_one_or_none()
    solved = (await db.execute(
        select(func.count()).select_from(PracticeAttempt).where(
            PracticeAttempt.user_id == user.id, PracticeAttempt.problem_slug == slug, PracticeAttempt.verdict == "AC")
    )).scalar_one() > 0
    return PracticeProblemDetail(
        slug=p.slug, title=p.title, difficulty=p.difficulty, topics=list(p.topics), statement=p.statement,
        input_format=p.input_format, output_format=p.output_format, constraints=p.constraints, hint=p.hint,
        samples=[PracticeSample(input=c.input, output=c.output) for c in sample_cases(slug)],
        test_count=len(all_cases(slug)), starter_code=starter_code(p), solved=solved,
        last_attempt=PracticeLastAttempt.model_validate(last) if last else None,
        judge_online=await judge.online(),
    )


def _whole(v: object) -> int | None:
    """The judge reports CPU time with decimals (15.352 ms); the app shows whole numbers."""
    return round(v) if isinstance(v, int | float) and not isinstance(v, bool) else None


def _result(report: dict, cases: list[Case], solved: bool) -> PracticeResult:
    verdict = str(report.get("verdict") or "IE")
    verdict = verdict if verdict in _MESSAGES else "IE"
    out: list[PracticeCaseResult] = []
    for i, raw in enumerate(report.get("cases") or []):
        if not isinstance(raw, dict) or i >= len(cases):
            continue
        case = cases[i]
        shown = case.sample  # samples and the learner's own input: nothing to hide
        v = str(raw.get("verdict") or "IE")
        out.append(PracticeCaseResult(
            index=i, sample=shown, verdict=v if v in _MESSAGES else "IE", passed=bool(raw.get("passed")),
            input=case.input if shown else None,
            expected=(case.output or None) if shown else None,
            stdout=str(raw.get("stdout") or "") if shown else None,
            stderr=(str(raw.get("stderr") or "") or None) if shown else None,
            cpu_ms=_whole(raw.get("cpuMs")),
            memory_kb=_whole(raw.get("memoryKb")),
        ))
    passed = sum(1 for c in out if c.passed)
    if verdict == "AC" and passed != len(cases):
        verdict = "IE"  # never call it solved unless every test came back passed
    first = next((c for c in out if not c.passed), None)
    where = (f"{'sample' if first.sample else 'hidden test'} {first.index + 1} of {len(cases)}" if first
             else "a test")
    message = _MESSAGES[verdict].format(where=where)
    if verdict == "AC":
        message = f"All {len(cases)} tests passed." if len(cases) > 1 else "The test passed."
    return PracticeResult(verdict=verdict, message=message, passed=passed, total=len(cases),
                          compile_output=str(report.get("compileOutput") or "") or None, cases=out, solved=solved)


@router.post("/{slug}/run", response_model=PracticeResult, dependencies=_RUN_DEPS)
async def run_code(slug: str, body: PracticeRunIn, user: CurrentUser = Depends(get_current_user),
                   db: AsyncSession = Depends(get_db)) -> PracticeResult:
    """Try code on the samples, or on the learner's own input. Not saved."""
    _problem(slug)
    if body.custom_input is not None:
        cases = [Case(input=body.custom_input, output="", sample=True)]
    else:
        cases = list(sample_cases(slug))
    jc = [judge.JudgeCase(input=c.input if c.input.endswith("\n") else c.input + "\n", output=c.output or None)
          for c in cases]
    report = await judge.run(body.language, body.source, jc, user=str(user.id))
    solved, _ = await _solved_slugs(db, user)
    result = _result(report, cases, slug in solved)
    if body.custom_input is not None and result.verdict == "AC":
        result.message = "It ran. Compare the output with what you expected."
    return result


@router.post("/{slug}/submit", response_model=PracticeResult, dependencies=_RUN_DEPS)
async def submit_code(slug: str, body: PracticeSubmitIn, user: CurrentUser = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)) -> PracticeResult:
    """Judge code on the samples and the hidden tests, and save the attempt."""
    _problem(slug)
    cases = list(all_cases(slug))
    report = await judge.run(body.language, body.source,
                             [judge.JudgeCase(input=c.input, output=c.output) for c in cases], user=str(user.id))
    result = _result(report, cases, False)
    if result.verdict != "IE":
        db.add(PracticeAttempt(user_id=user.id, problem_slug=slug, language=body.language, verdict=result.verdict,
                               passed=result.passed, total=result.total, source=body.source))
        await db.flush()
    solved, _ = await _solved_slugs(db, user)
    result.solved = slug in solved
    return result
