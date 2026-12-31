"""Coding practice end to end, with a stand-in for the judge that answers like the real one."""

import pytest

from app.modules.practice.problems import all_cases, sample_cases
from app.services import judge

pytestmark = pytest.mark.db

SLUG = "sum-of-array"


@pytest.fixture
def fake_judge(monkeypatch):
    """Passes code containing CORRECT; anything else gets the third test wrong; 'broken' doesn't compile."""
    calls: list[dict] = []

    async def run(language, source, cases, user=None):
        calls.append({"language": language, "source": source, "cases": cases, "user": user})
        if "broken" in source:
            return {"verdict": "CE", "compileOutput": "main.cpp:1: error: expected ';'", "cases": []}
        results = []
        for i, c in enumerate(cases):
            ok = "CORRECT" in source or i < 2
            results.append({"index": i, "passed": ok, "verdict": "AC" if ok else "WA",
                            "stdout": c.output if ok else "0\n", "expected": c.output or "", "cpuMs": 3,
                            "memoryKb": 4000})
        first = next((r for r in results if not r["passed"]), None)
        return {"verdict": first["verdict"] if first else "AC", "cases": results}

    async def online():
        return True

    monkeypatch.setattr(judge, "run", run)
    monkeypatch.setattr(judge, "online", online)
    return calls


async def test_suggested_only_for_cs_profiles(make_user):
    cs, other = make_user(), make_user()
    assert (await cs.patch("/api/v1/users/me", json={"class_label": "B.Tech CSE, year 3"})).status_code == 200
    assert (await other.patch("/api/v1/users/me", json={"class_label": "BA History"})).status_code == 200

    s = (await cs.get("/api/v1/practice/suggestion")).json()
    assert s == {"suggested": True, "reason": "CSE", "source": "Class or course"}
    assert (await other.get("/api/v1/practice/suggestion")).json()["suggested"] is False

    # Anyone can still open practice; it just isn't suggested to them.
    r = await other.get("/api/v1/practice")
    assert r.status_code == 200 and r.json()["total"] >= 10 and r.json()["suggestion"]["suggested"] is False


async def test_preparation_profile_counts_too(make_user):
    u = make_user()
    prefs = {"learning_context": {"status": "student", "role_or_apprenticeship": "SDE intern",
                                  "skill_level": "beginner"}}
    assert (await u.patch("/api/v1/users/me", json={"preferences": prefs})).status_code == 200
    assert (await u.get("/api/v1/practice/suggestion")).json()["source"] == "Target role"


async def test_problem_shows_samples_but_never_hidden_tests(make_user, fake_judge):
    u = make_user()
    d = (await u.get(f"/api/v1/practice/{SLUG}")).json()
    assert d["test_count"] == len(all_cases(SLUG)) and len(d["samples"]) == len(sample_cases(SLUG))
    assert set(d["starter_code"]) == {"py", "cpp", "c"} and d["last_attempt"] is None and d["solved"] is False
    hidden_inputs = {c.input for c in all_cases(SLUG) if not c.sample}
    assert not any(h in str(d) for h in hidden_inputs if len(h) > 6)

    r = await u.post(f"/api/v1/practice/{SLUG}/submit", json={"language": "py", "source": "print(0)"})
    assert r.status_code == 200, r.text
    res = r.json()
    assert res["verdict"] == "WA" and res["passed"] == 2 and res["total"] == len(all_cases(SLUG))
    assert res["message"] == f"Wrong answer on hidden test 3 of {len(all_cases(SLUG))}."
    hidden = [c for c in res["cases"] if not c["sample"]]
    assert hidden and all(c["input"] is None and c["expected"] is None and c["stdout"] is None for c in hidden)
    assert res["cases"][0]["input"] == sample_cases(SLUG)[0].input


async def test_run_uses_samples_or_custom_input_and_saves_nothing(make_user, fake_judge):
    u = make_user()
    r = await u.post(f"/api/v1/practice/{SLUG}/run", json={"language": "cpp", "source": "int main(){}"})
    assert r.status_code == 200 and r.json()["total"] == len(sample_cases(SLUG))
    assert len(fake_judge[-1]["cases"]) == len(sample_cases(SLUG)) and fake_judge[-1]["user"] == str(u.id)

    r = await u.post(f"/api/v1/practice/{SLUG}/run",
                     json={"language": "py", "source": "print(input())", "custom_input": "2\n1 1"})
    res = r.json()
    assert res["total"] == 1 and res["cases"][0]["input"] == "2\n1 1" and "It ran" in res["message"]
    assert fake_judge[-1]["cases"][0].output is None
    assert (await u.get(f"/api/v1/practice/{SLUG}")).json()["last_attempt"] is None


async def test_solving_is_saved_and_follows_the_learner(make_user, fake_judge):
    u, someone_else = make_user(), make_user()
    r = await u.post(f"/api/v1/practice/{SLUG}/submit", json={"language": "c", "source": "broken"})
    assert r.json()["verdict"] == "CE" and "expected ';'" in r.json()["compile_output"]
    r = await u.post(f"/api/v1/practice/{SLUG}/submit", json={"language": "py", "source": "# CORRECT\nprint(1)"})
    assert r.json()["verdict"] == "AC" and r.json()["solved"] is True

    d = (await u.get(f"/api/v1/practice/{SLUG}")).json()
    assert d["solved"] and d["last_attempt"]["language"] == "py" and "CORRECT" in d["last_attempt"]["source"]
    overview = (await u.get("/api/v1/practice")).json()
    assert overview["solved"] == 1
    assert next(p for p in overview["problems"] if p["slug"] == SLUG)["solved"] is True

    # Another learner sees none of it.
    other = (await someone_else.get(f"/api/v1/practice/{SLUG}")).json()
    assert other["last_attempt"] is None and other["solved"] is False
    assert (await someone_else.get("/api/v1/practice")).json()["solved"] == 0


async def test_offline_judge_and_bad_requests(make_user, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "judge_url", "")
    u = make_user()
    assert (await u.get("/api/v1/practice")).json()["judge_online"] is False
    r = await u.post(f"/api/v1/practice/{SLUG}/submit", json={"language": "py", "source": "print(1)"})
    assert r.status_code == 503 and r.json()["error"]["code"] == "JUDGE_OFFLINE"
    assert (await u.get(f"/api/v1/practice/{SLUG}")).json()["last_attempt"] is None

    assert (await u.get("/api/v1/practice/no-such-problem")).status_code == 404
    r = await u.post(f"/api/v1/practice/{SLUG}/run", json={"language": "java", "source": "x"})
    assert r.status_code == 422
    r = await u.post(f"/api/v1/practice/{SLUG}/run", json={"language": "py", "source": "x" * 70_000})
    assert r.status_code == 422


async def test_switched_off_hides_everything(make_user, fake_judge, monkeypatch):
    """PRACTICE_ENABLED off (the default until the judge server is live): no suggestion and no routes, even for CS."""
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "practice_enabled", False)
    u = make_user()
    assert (await u.patch("/api/v1/users/me", json={"class_label": "B.Tech CSE, year 3"})).status_code == 200
    assert (await u.get("/api/v1/practice/suggestion")).json() == {"suggested": False, "reason": None, "source": None}
    for r in (await u.get("/api/v1/practice"), await u.get(f"/api/v1/practice/{SLUG}"),
              await u.post(f"/api/v1/practice/{SLUG}/run", json={"language": "py", "source": "print(1)"}),
              await u.post(f"/api/v1/practice/{SLUG}/submit", json={"language": "py", "source": "print(1)"})):
        assert r.status_code == 404 and r.json()["error"]["code"] == "PRACTICE_OFF"
    assert fake_judge == []
