"""Serverless mode (JOBS_INLINE=true): polling runs the job, no worker process involved."""

import pytest

from app.core.config import get_settings

pytestmark = pytest.mark.db


@pytest.fixture
def inline_mode(monkeypatch):
    monkeypatch.setattr(get_settings(), "jobs_inline", True)


async def test_polling_runs_roadmap_and_document_jobs(make_user, inline_mode):
    u, other = make_user(), make_user()
    goal = (await u.post("/api/v1/goals", json={"title": "Inline Roadmap", "daily_minutes": 30})).json()
    r = await u.post("/api/v1/roadmaps/generate", json={"goal_id": goal["id"]})
    assert r.status_code == 202
    job_id = r.json()["job_id"]
    # Another learner polling (or guessing) the id can't run or see it.
    assert (await other.get(f"/api/v1/jobs/{job_id}")).status_code == 404
    job = (await u.get(f"/api/v1/jobs/{job_id}")).json()
    assert job["status"] == "completed" and job["result"]["roadmap_id"]

    r = await u.post("/api/v1/documents/text", json={"title": "Inline notes", "text": "inline body text " * 40})
    doc = r.json()["document"]
    status = (await u.get(f"/api/v1/documents/{doc['id']}/status")).json()
    assert status["status"] == "ready" and status["job_status"] == "completed"


async def test_jobs_wait_for_a_poll_when_inline_is_off(make_user):
    u = make_user()
    goal = (await u.post("/api/v1/goals", json={"title": "Worker Roadmap", "daily_minutes": 30})).json()
    job_id = (await u.post("/api/v1/roadmaps/generate", json={"goal_id": goal["id"]})).json()["job_id"]
    assert (await u.get(f"/api/v1/jobs/{job_id}")).json()["status"] == "queued"
    from tests.conftest import drain_jobs

    await drain_jobs()
