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


async def test_youtube_link_with_an_api_key_is_read(make_user, inline_mode, monkeypatch):
    """The video details lookup only runs when YOUTUBE_API_KEY is set, as it is in production."""
    import httpx
    from pydantic import SecretStr

    from app.modules.documents import router
    from app.services.chunking import Page
    from app.services.extraction import Extracted
    from app.workers import tasks

    async def no_title(url):
        return None

    async def transcript(video_id, language):
        return Extracted([Page(0, "Index laws add the powers when the bases match. " * 5)])

    item = {"snippet": {"title": "Index laws", "channelTitle": "Maths"}, "contentDetails": {"duration": "PT18M"}}
    real = httpx.AsyncClient
    monkeypatch.setattr(router, "oembed_title", no_title)
    monkeypatch.setattr(tasks, "extract_youtube", transcript)
    monkeypatch.setattr(get_settings(), "youtube_api_key", SecretStr("test-key"))
    u = make_user()
    with monkeypatch.context() as m:
        m.setattr(tasks.httpx, "AsyncClient", lambda **kw: real(
            transport=httpx.MockTransport(lambda q: httpx.Response(200, json={"items": [item]})), **kw))
        r = await u.post("/api/v1/documents/link", json={"url": "https://youtu.be/dQw4w9WgXcQ"})
        doc_id = r.json()["document"]["id"]
        status = (await u.get(f"/api/v1/documents/{doc_id}/status")).json()
    assert status["status"] == "ready", status
    doc = (await u.get(f"/api/v1/documents/{doc_id}")).json()
    assert doc["title"] == "Index laws" and doc["metadata"]["duration_seconds"] == 1080


async def test_cron_finishes_jobs_nobody_is_polling(make_user, client, monkeypatch):
    """A learner who closes the app before a job (or its retry) has run still gets their source."""
    settings = get_settings()
    monkeypatch.setattr(settings, "cron_secret", type(settings.cron_secret)("s3cret-cron-value-123"))
    auth = {"Authorization": "Bearer s3cret-cron-value-123"}
    ids = []
    for u in (make_user(), make_user()):
        r = await u.post("/api/v1/documents/text", json={"title": "Left", "text": "left behind text " * 40})
        ids.append((u, r.json()["document"]["id"]))

    assert (await client.post("/api/v1/cron/jobs", headers={"Authorization": "Bearer nope"})).status_code == 401
    # Off when a worker process does the work.
    assert (await client.post("/api/v1/cron/jobs", headers=auth)).json() == {"recovered": 0, "ran": 0}

    monkeypatch.setattr(settings, "jobs_inline", True)
    out = (await client.post("/api/v1/cron/jobs", headers=auth)).json()
    assert out["ran"] >= 2
    for u, doc_id in ids:
        assert (await u.get(f"/api/v1/documents/{doc_id}")).json()["status"] == "ready"
    assert (await client.post("/api/v1/cron/jobs", headers=auth)).json()["ran"] == 0


@pytest.mark.parametrize(("error", "tries"), [("IpBlocked", 1), ("YouTubeRequestFailed", 3)])
async def test_video_is_kept_as_a_link_when_youtube_refuses_its_transcript(make_user, inline_mode, monkeypatch,
                                                                         error, tries):
    from sqlalchemy import func, update

    from app.core.database import service_session
    from app.models import Job
    from app.modules.documents import router
    from app.services import extraction

    calls = []

    async def title(url):
        return "Index laws"

    def refuse(video_id, languages):
        calls.append(video_id)
        raise type(error, (Exception,), {})("refused")

    monkeypatch.setattr(router, "oembed_title", title)
    monkeypatch.setattr(extraction, "_fetch_transcript", refuse)
    u = make_user()
    doc_id = (await u.post("/api/v1/documents/link", json={"url": "https://youtu.be/dQw4w9WgXcQ"})
              ).json()["document"]["id"]
    for _ in range(tries):
        assert (await u.get(f"/api/v1/documents/{doc_id}")).json()["status"] == "queued"
        async with service_session() as s:  # skip the retry backoff
            await s.execute(update(Job).where(Job.status == "queued").values(run_after=func.now()))
        status = (await u.get(f"/api/v1/documents/{doc_id}/status")).json()
    assert len(calls) == tries
    assert status["status"] == "partial" and status["job_status"] == "completed" and status["chunk_count"] == 0
    assert "saved it as a link" in status["failure_message"]
    r = await u.post("/api/v1/flashcards/generate", json={"document_id": doc_id, "count": 3})
    assert r.status_code == 409 and r.json()["error"]["code"] == "DOCUMENT_HAS_NO_TEXT", r.text
    again = await u.post(f"/api/v1/documents/{doc_id}/retry")  # the learner can try again
    assert again.status_code == 202
    await u.post(f"/api/v1/jobs/{again.json()['job_id']}/cancel")


async def test_retry_waits_for_the_job_that_is_still_closing(make_user, inline_mode):
    """A source is saved just before its job is marked completed. A retry in between must not strand it."""
    from sqlalchemy import update

    from app.core.database import service_session
    from app.models import Document, Job

    u = make_user()
    r = await u.post("/api/v1/documents/text", json={"title": "Notes", "text": "index laws add the powers " * 40})
    doc_id, job_id = r.json()["document"]["id"], r.json()["job_id"]
    async with service_session() as s:
        await s.execute(update(Document).where(Document.id == doc_id).values(status="partial"))
        await s.execute(update(Job).where(Job.id == job_id).values(status="running"))
    r = await u.post(f"/api/v1/documents/{doc_id}/retry")
    assert r.status_code == 409 and r.json()["error"]["code"] == "STILL_PROCESSING", r.text
    assert (await u.get(f"/api/v1/documents/{doc_id}")).json()["status"] == "partial"

    async with service_session() as s:
        await s.execute(update(Job).where(Job.id == job_id).values(status="completed"))
    assert (await u.post(f"/api/v1/documents/{doc_id}/retry")).status_code == 202
    assert (await u.get(f"/api/v1/documents/{doc_id}/status")).json()["status"] == "ready"


@pytest.mark.parametrize("read", [False, True])
async def test_a_source_whose_job_was_stopped_can_be_tried_again(make_user, inline_mode, monkeypatch, read):
    """The server can stop a job partway, so it never reports back. After its last try the source must say it failed,
    unless it had already been read."""
    from types import SimpleNamespace

    from sqlalchemy import text

    from app.core.database import service_session
    from app.workers import inline

    async def always(*_args):
        return True, 0

    monkeypatch.setattr(inline, "get_rate_limiter", lambda: SimpleNamespace(hit=always))
    u = make_user()
    r = await u.post("/api/v1/documents/text", json={"title": "Stopped", "text": "stopped partway text " * 40})
    doc_id, job_id = r.json()["document"]["id"], r.json()["job_id"]
    async with service_session() as s:
        await s.execute(text("update jobs set status = 'running', attempts = max_attempts, "
                             "locked_at = now() - interval '1 day' where id = :id"), {"id": job_id})
        await s.execute(text("update documents set status = :st where id = :id"),
                        {"id": doc_id, "st": "ready" if read else "processing"})
    status = (await u.get(f"/api/v1/documents/{doc_id}/status")).json()
    if read:
        assert status["status"] == "ready"
        return
    assert status["status"] == "failed" and status["retryable"] and "took too long" in status["failure_message"]
    assert (await u.post(f"/api/v1/documents/{doc_id}/retry")).status_code == 202
    assert (await u.get(f"/api/v1/documents/{doc_id}/status")).json()["status"] == "ready"
