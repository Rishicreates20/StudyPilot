"""Real solutions through the real Code+ judge. Opt-in: set PRACTICE_JUDGE_URL (and PRACTICE_JUDGE_KEY).

    docker run -d --privileged --cgroupns=private -p 8080:8080 -e JUDGE_API_KEY=testkey codeplus-judge
    PRACTICE_JUDGE_URL=http://localhost:8080 PRACTICE_JUDGE_KEY=testkey \
        pytest tests/integration/test_practice_judge_e2e.py

This checks that every problem's tests are solvable inside the judge's limits in each language we have a solution
for, and that common mistakes get the verdict a learner should see.
"""

import os
from pathlib import Path

import pytest
from pydantic import SecretStr

from app.modules.practice.problems import BY_SLUG

URL = os.environ.get("PRACTICE_JUDGE_URL", "")
pytestmark = [pytest.mark.db, pytest.mark.skipif(not URL, reason="PRACTICE_JUDGE_URL not set")]
HERE = Path(__file__).resolve().parent.parent / "practice_solutions"
EXT = {".py": "py", ".cpp": "cpp", ".c": "c"}
RIGHT = sorted(p for p in HERE.iterdir() if p.suffix in EXT)
WRONG = sorted(p for p in (HERE / "wrong").iterdir() if p.suffix in EXT)


@pytest.fixture(autouse=True)
def real_judge(monkeypatch):
    from app.core.config import get_settings
    from app.services import judge

    monkeypatch.setattr(get_settings(), "judge_url", URL)
    monkeypatch.setattr(get_settings(), "judge_api_key", SecretStr(os.environ.get("PRACTICE_JUDGE_KEY", "")))
    monkeypatch.setattr(get_settings(), "practice_runs_per_minute", 1000)
    monkeypatch.setattr(judge, "_health", None)


def test_every_problem_has_a_solution():
    assert {p.stem for p in RIGHT} == set(BY_SLUG)


@pytest.mark.parametrize("path", RIGHT, ids=lambda p: p.name)
async def test_reference_solutions_are_accepted(make_user, path):
    u = make_user()
    r = await u.post(f"/api/v1/practice/{path.stem}/submit",
                     json={"language": EXT[path.suffix], "source": path.read_text()})
    assert r.status_code == 200, r.text
    res = r.json()
    assert res["verdict"] == "AC", (res["message"], res.get("compile_output"), [c["verdict"] for c in res["cases"]])
    assert res["passed"] == res["total"] and res["solved"]


@pytest.mark.parametrize("path", WRONG, ids=lambda p: p.name)
async def test_common_mistakes_get_the_right_verdict(make_user, path):
    slug, expected = path.name.split(".")[:2]
    u = make_user()
    r = await u.post(f"/api/v1/practice/{slug}/submit", json={"language": EXT[path.suffix], "source": path.read_text()})
    assert r.status_code == 200, r.text
    assert r.json()["verdict"] == expected, r.json()["message"]
    assert r.json()["solved"] is False


async def test_run_on_samples_and_custom_input(make_user):
    u = make_user()
    src = (HERE / "sum-of-array.py").read_text()
    r = (await u.post("/api/v1/practice/sum-of-array/run", json={"language": "py", "source": src})).json()
    assert r["verdict"] == "AC" and r["cases"][0]["stdout"].strip() == "15" and r["cases"][0]["cpu_ms"] is not None
    r = (await u.post("/api/v1/practice/sum-of-array/run",
                      json={"language": "py", "source": src, "custom_input": "3\n1 2 39"})).json()
    assert r["cases"][0]["stdout"].strip() == "42"
