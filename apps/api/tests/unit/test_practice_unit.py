"""Coding practice without a database: who it's suggested to, the problem bank, and the judge client."""

import json

import httpx
import pytest

from app.modules.practice import eligibility
from app.modules.practice.problems import LANGUAGES, MAX_CASES, PROBLEMS, all_cases, sample_cases, starter_code
from app.services import judge


def ctx(**kw):
    return {"learning_context": {"status": "student", "skill_level": "beginner", **kw}}


@pytest.mark.parametrize("label, prefs, matched", [
    ("B.Tech CSE, year 3", None, "CSE"),
    ("BTech IT 2nd year", None, "BTech IT"),
    ("BSc Computer Science, year 2", None, "Computer Science"),
    ("BCA final year", None, "BCA"),
    ("B.E. AI & DS", None, "AI"),
    (None, ctx(role_or_apprenticeship="Software Development Engineer"), "Software"),
    (None, ctx(exam_or_certification="GATE CS 2027"), "CS"),
    (None, ctx(preferred_subjects=["Physics", "Data Structures"]), "Data Structures"),
    (None, ctx(learning_goals="crack coding rounds in placements"), "coding"),
    (None, ctx(preferred_subjects=["C++"]), "C++"),
    ("GATE CS · Google · SDE", None, "CS"),
])
def test_cs_profiles_get_practice_suggested(label, prefs, matched):
    e = eligibility.check(label, prefs)
    assert e.suggested and e.matched == matched


@pytest.mark.parametrize("label, prefs", [
    (None, None),
    ("", {}),
    ("B.Tech Mechanical, year 2", ctx(exam_or_certification="GATE ME")),
    ("Class 12 Science", ctx(preferred_subjects=["Physics", "Chemistry"])),
    ("BCom", ctx(exam_or_certification="CS Executive", learning_goals="clear the company secretary exam")),
    ("MBBS", ctx(learning_goals="it is my dream to pass NEET PG")),
    ("Tata Steel apprentice", ctx(role_or_apprenticeship="Fitter trade apprentice")),
])
def test_other_profiles_dont(label, prefs):
    assert not eligibility.check(label, prefs).suggested


def test_problem_bank_is_judgeable():
    slugs = [p.slug for p in PROBLEMS]
    assert len(slugs) == len(set(slugs)) >= 10
    for p in PROBLEMS:
        cases = all_cases(p.slug)
        assert 3 <= len(cases) <= MAX_CASES, p.slug
        assert [c.sample for c in cases[:len(p.samples)]] == [True] * len(p.samples)
        assert not any(c.sample for c in cases[len(p.samples):]), p.slug
        assert all(c.output.strip() for c in cases), p.slug
        assert all(len(c.input.encode()) < 1024 * 1024 for c in cases), p.slug  # the judge's per-case limit
        assert sum(len(c.input) for c in cases) < 4 * 1024 * 1024, p.slug
        assert set(starter_code(p)) == set(LANGUAGES)
    # Hidden tests are the same on every server.
    assert all_cases.__wrapped__("count-islands") == all_cases("count-islands")


def test_reference_answers_match_hand_worked_samples():
    expect = {
        "sum-of-array": ["15", "5"], "second-largest": ["7", "-1"], "reverse-words": ["blue is sky the", "world hello"],
        "balanced-brackets": ["YES", "NO"], "first-position": ["1\n4\n-1", "0"], "count-primes": ["4", "10"],
        "climbing-stairs": ["3", "8"], "best-subarray": ["6", "-1"], "pair-count": ["3", "0"],
        "longest-unique-run": ["3", "3"], "merge-intervals": ["3\n1 6\n8 10\n15 18", "1\n1 5"],
        "count-islands": ["3", "0"], "edit-distance": ["3", "3"],
    }
    assert set(expect) == {p.slug for p in PROBLEMS}
    for slug, outs in expect.items():
        assert [c.output for c in sample_cases(slug)] == outs, slug


class _Transport:
    def __init__(self, handler):
        self.handler = handler
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        return self.handler(request)


@pytest.fixture
def judge_at(monkeypatch):
    from app.core.config import get_settings

    def _install(handler, url="https://judge.test", key="k3y"):
        monkeypatch.setattr(get_settings(), "judge_url", url)
        monkeypatch.setattr(get_settings(), "judge_api_key", type(get_settings().judge_api_key)(key))
        monkeypatch.setattr(judge, "_health", None)
        t = _Transport(handler)
        real = httpx.AsyncClient
        monkeypatch.setattr(judge.httpx, "AsyncClient",
                            lambda **kw: real(transport=httpx.MockTransport(t), **kw))
        return t

    return _install


async def test_run_sends_the_key_and_cases(judge_at):
    t = judge_at(lambda r: httpx.Response(200, json={"verdict": "AC", "cases": [{"verdict": "AC", "passed": True}]}))
    report = await judge.run("py", "print(1)", [judge.JudgeCase("x\n", "1\n")], user="learner-1")
    assert report["verdict"] == "AC"
    sent = t.requests[0]
    assert sent.url == "https://judge.test/run" and sent.headers["X-Judge-Key"] == "k3y"
    assert sent.headers["X-Judge-User"] == "learner-1"
    assert json.loads(sent.content) == {"language": "py", "source": "print(1)",
                                        "cases": [{"input": "x\n", "output": "1\n"}]}


@pytest.mark.parametrize("status, body, err", [
    (429, {"error": "You already have code running."}, judge.JudgeBusy),
    (503, {"error": "The judge is busy."}, judge.JudgeBusy),
    (401, {"error": "The judge key is wrong."}, judge.JudgeUnavailable),
    (500, {"error": "internal"}, judge.JudgeUnavailable),
])
async def test_judge_errors_become_plain_messages(judge_at, status, body, err):
    judge_at(lambda r: httpx.Response(status, json=body))
    with pytest.raises(err):
        await judge.run("py", "print(1)", [judge.JudgeCase("")])


async def test_bad_code_message_is_passed_on(judge_at):
    judge_at(lambda r: httpx.Response(413, json={"error": "source is over 64 KB."}))
    with pytest.raises(judge.AppError) as e:
        await judge.run("py", "x", [judge.JudgeCase("")])
    assert e.value.status_code == 400 and "64 KB" in e.value.message


async def test_unreachable_judge_is_reported_offline(judge_at):
    def down(r):
        raise httpx.ConnectError("refused")

    judge_at(down)
    with pytest.raises(judge.JudgeUnavailable):
        await judge.run("py", "x", [judge.JudgeCase("")])
    assert await judge.online() is False


async def test_without_a_judge_url_running_is_off(judge_at):
    judge_at(lambda r: httpx.Response(200, json={"ok": True}), url="")
    assert await judge.online() is False
    with pytest.raises(judge.JudgeOffline):
        await judge.run("py", "x", [judge.JudgeCase("")])


async def test_health_is_cached(judge_at):
    t = judge_at(lambda r: httpx.Response(200, json={"ok": True, "workers": 2}))
    assert await judge.online() and await judge.online()
    assert len(t.requests) == 1


def test_practice_is_off_by_default(monkeypatch):
    from app.core.config import Settings

    monkeypatch.delenv("PRACTICE_ENABLED", raising=False)
    assert Settings(_env_file=None).practice_enabled is False
