"""Per-learner AI and video-search limits (durable in Postgres) and the usage endpoint."""

import uuid
from datetime import UTC, datetime

import pytest
from pydantic import SecretStr

from app.core import quotas
from app.core.config import get_settings
from app.modules.resources import providers

pytestmark = pytest.mark.db


async def _goal(u, title="Limits Goal"):
    return (await u.post("/api/v1/goals", json={"title": title, "daily_minutes": 30})).json()


async def test_ai_per_minute_limit_returns_429_with_retry_after(make_user, monkeypatch):
    monkeypatch.setattr(get_settings(), "rate_limit_ai_per_minute", 2)
    u, other = make_user(), make_user()
    goal = await _goal(u)
    codes = [(await u.post("/api/v1/roadmaps/generate", json={"goal_id": goal["id"]})).status_code
             for _ in range(3)]
    assert codes[:2] == [202, 202]
    r = await u.post("/api/v1/roadmaps/generate", json={"goal_id": goal["id"]})
    assert r.status_code == 429
    body = r.json()["error"]
    assert body["code"] == "RATE_LIMITED" and body["retryable"] is True
    assert "seconds" in body["message"]
    assert 1 <= int(r.headers["Retry-After"]) <= 61
    # Limits are per learner.
    other_goal = await _goal(other)
    assert (await other.post("/api/v1/roadmaps/generate", json={"goal_id": other_goal["id"]})).status_code == 202


async def test_ai_daily_limit_and_usage(make_user, monkeypatch):
    monkeypatch.setattr(get_settings(), "rate_limit_ai_per_minute", 0)
    monkeypatch.setattr(get_settings(), "ai_daily_limit_per_user", 2)
    u = make_user()
    usage = (await u.get("/api/v1/users/me/usage")).json()
    assert usage["ai_generations"] == {"used": 0, "limit": 2, "remaining": 2}
    goal = await _goal(u)
    for _ in range(2):
        assert (await u.post("/api/v1/roadmaps/generate", json={"goal_id": goal["id"]})).status_code == 202
    r = await u.post("/api/v1/roadmaps/generate", json={"goal_id": goal["id"]})
    assert r.status_code == 429
    err = r.json()["error"]
    assert err["code"] == "AI_DAILY_LIMIT" and err["retryable"] is False
    assert "2 AI generations" in err["message"] and "midnight" in err["message"]
    assert {d["field"] for d in err["details"]} == {"limit", "resets_at"}
    usage = (await u.get("/api/v1/users/me/usage")).json()
    assert usage["ai_generations"] == {"used": 2, "limit": 2, "remaining": 0}
    assert datetime.fromisoformat(usage["resets_at"]) > datetime.now(UTC)
    # Other AI endpoints share the same allowance.
    r = await u.post("/api/v1/ai/ask", json={"question": "What is a limit?"})
    assert r.status_code == 429 and r.json()["error"]["code"] == "AI_DAILY_LIMIT"


async def test_global_ai_cap(make_user, monkeypatch):
    monkeypatch.setattr(get_settings(), "rate_limit_ai_per_minute", 0)
    start, _ = quotas.day_window()
    used = await quotas.peek("ai:day", quotas.GLOBAL, start)
    monkeypatch.setattr(get_settings(), "ai_daily_limit_global", used + 1)
    a, b = make_user(), make_user()
    ga, gb = await _goal(a), await _goal(b)
    assert (await a.post("/api/v1/roadmaps/generate", json={"goal_id": ga["id"]})).status_code == 202
    r = await b.post("/api/v1/roadmaps/generate", json={"goal_id": gb["id"]})
    assert r.status_code == 429 and r.json()["error"]["code"] == "AI_CAPACITY_REACHED"


async def test_video_search_daily_limit_per_learner(monkeypatch):
    monkeypatch.setattr(get_settings(), "youtube_api_key", SecretStr("test-key"))
    monkeypatch.setattr(get_settings(), "video_search_daily_limit_per_user", 2)
    calls = []

    async def fake_get(_client, endpoint, params):
        calls.append(endpoint)
        return {"items": []}

    monkeypatch.setattr(providers, "_youtube_get", fake_get)
    uid, other = uuid.uuid4(), uuid.uuid4()
    for i in range(2):
        assert await providers.youtube_search(f"limit query {uid} {i}", None, user_id=uid) == []
    with pytest.raises(providers.ProviderUnavailable) as exc:
        await providers.youtube_search(f"limit query {uid} 3", None, user_id=uid)
    assert exc.value.reason == "daily_limit"
    assert calls == ["search", "search"]
    assert await providers.youtube_search(f"limit query {other}", None, user_id=other) == []


async def test_counter_store_failure_fails_open(monkeypatch):
    from contextlib import asynccontextmanager

    @asynccontextmanager
    async def broken():
        raise RuntimeError("db down")
        yield  # pragma: no cover

    monkeypatch.setattr(quotas, "service_session", broken)
    monkeypatch.setattr(get_settings(), "rate_limit_ai_per_minute", 1)
    monkeypatch.setattr(get_settings(), "ai_daily_limit_per_user", 1)
    uid = uuid.uuid4()
    for _ in range(3):
        await quotas.check_ai(uid)  # never raises
