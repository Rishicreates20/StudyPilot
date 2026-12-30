"""The AI tutor's two optional sources: the web (when the learner allows it) and their own past questions."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import asyncpg
import pytest
from pydantic import SecretStr

from app.core.config import get_settings
from app.modules.history import store
from app.services import web_search
from app.services.web_search import WebResult, WebSearch

pytestmark = pytest.mark.db
ASK = "/api/v1/ai/ask"


@pytest.fixture
def web(monkeypatch):
    monkeypatch.setattr(get_settings(), "tavily_api_key", SecretStr("test-key"))
    calls: list[list[str]] = []
    reply = WebSearch("ok", [WebResult("w1", "GATE 2027", "https://gate.example/dates", "GATE is on 6 February.",
                                       "2026-11-10")])

    async def search(queries):
        calls.append(queries)
        return search.reply

    search.reply = reply
    monkeypatch.setattr(web_search, "search", search)
    search.calls = calls
    return search


async def _ask(u, question: str, **kw) -> dict:
    r = await u.post(ASK, json={"question": question, **kw})
    assert r.status_code == 200, r.text
    return r.json()


async def _move(question: str, when: datetime) -> None:
    conn = await asyncpg.connect(get_settings().history_dsn)
    try:
        done = await conn.execute("update ai_questions set created_at = $2 where question = $1", question, when)
        assert done == "UPDATE 1"
    finally:
        await conn.close()


async def test_web_answers_link_only_to_returned_results(make_user, web):
    u = make_user()
    out = await _ask(u, "When is GATE 2027?", web=True)
    assert web.calls == [["When is GATE 2027?"]]  # the repeated query ran once
    assert out["web_status"] == "searched" and out["grounded"] is False and out["citations"] == []
    assert out["answer"] == "From the web: GATE is on 6 February. [1]. Also this and ."
    assert out["web_sources"] == [{"number": 1, "title": "GATE 2027", "url": "https://gate.example/dates",
                                   "site": "gate.example", "published": "2026-11-10"}]
    saved = (await u.get(f"/api/v1/ai/history/{out['history_id']}")).json()
    assert saved["answer"]["web_sources"] == out["web_sources"] and saved["answer_preview"].startswith("From the web")


async def test_nothing_is_searched_unless_the_learner_allows_it(make_user, web):
    out = await _ask(make_user(), "When is GATE 2027?")
    assert web.calls == [] and out["web_status"] == "off" and out["web_sources"] == []


async def test_web_is_unavailable_without_a_key(make_user):
    u = make_user()
    assert (await u.get("/api/v1/ai/ask/options")).json() == {"web_search": False}
    assert (await _ask(u, "When is GATE 2027?", web=True))["web_status"] == "unavailable"


async def test_an_outage_still_gives_an_answer(make_user, web):
    web.reply = WebSearch("unavailable")
    u = make_user()
    assert (await u.get("/api/v1/ai/ask/options")).json() == {"web_search": True}
    out = await _ask(u, "When is GATE 2027?", web=True)
    assert out["web_status"] == "unavailable" and out["web_sources"] == [] and out["answer"]


async def test_daily_limit_is_per_learner(make_user, web, monkeypatch):
    monkeypatch.setattr(get_settings(), "web_search_daily_limit_per_user", 1)
    u = make_user()
    assert (await _ask(u, "When is GATE 2027?", web=True))["web_status"] == "searched"
    assert (await _ask(u, "When is JEE 2027?", web=True))["web_status"] == "daily_limit"
    assert (await _ask(make_user(), "When is JEE 2027?", web=True))["web_status"] == "searched"


async def test_past_questions_by_day_in_the_learners_time_zone(make_user):
    u, other = make_user(), make_user()
    now = datetime.now(UTC)
    await _ask(u, "Define osmosis for me")
    await _ask(u, "Define torque for me")
    await _ask(other, "Private question of someone else")
    # 20:00 UTC two days ago is already the next day, "yesterday", in India.
    evening = (now + timedelta(hours=5, minutes=30)).replace(hour=1, minute=30) - timedelta(days=1, hours=5, minutes=30)
    await _move("Define osmosis for me", evening)
    await _move("Private question of someone else", evening)
    out = await _ask(u, "What did I ask yesterday?", timezone="Asia/Kolkata")
    assert [p["question"] for p in out["past_questions"]] == ["Define osmosis for me"]  # q99 was dropped too
    assert out["answer"] == "Define osmosis for me"


async def test_past_questions_by_subject_and_when_nothing_matches(make_user):
    u = make_user()
    await _ask(u, "Explain a derivative simply")
    await _ask(u, "Explain friction simply")
    out = await _ask(u, "When did I ask about derivatives?")
    assert [p["question"] for p in out["past_questions"]] == ["Explain a derivative simply"]
    out = await _ask(u, "What did I ask on 3 January 2020?")
    assert out["past_questions"] == [] and out["answer"] == "There is no saved question for that."


async def test_recall_survives_a_history_outage(make_user, monkeypatch):
    async def down(*a, **k):
        raise store.HistoryUnavailable()

    monkeypatch.setattr(store, "recall", down)
    assert (await _ask(make_user(), "What did I ask yesterday?"))["past_questions"] == []
