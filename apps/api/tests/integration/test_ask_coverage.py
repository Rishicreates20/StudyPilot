"""Questions the learner's notes don't cover, and short questions asked from a topic."""

import pytest

from app.modules.rag import router as rag_router
from tests.integration.test_learning_flow import _goal_with_active_roadmap

pytestmark = pytest.mark.db


async def test_uncovered_question_is_explained_and_previewed(make_user):
    u = make_user()
    out = (await u.post("/api/v1/ai/ask", json={"question": "What is breadth-first search?"})).json()
    assert out["grounded"] is False and out["citations"] == [] and out["general_explanation"]

    [item] = (await u.get("/api/v1/ai/history")).json()["items"]
    assert item["answer_preview"] == out["general_explanation"]  # not "your notes don't cover this"


async def test_topic_steers_the_search_for_a_short_question(make_user, monkeypatch):
    searched = []
    original = rag_router.embed_query

    async def spy(query):
        searched.append(query)
        return await original(query)

    monkeypatch.setattr(rag_router, "embed_query", spy)
    u = make_user()
    _goal, roadmap = await _goal_with_active_roadmap(u)
    topic = roadmap["modules"][0]["topics"][0]
    for extra in ({"topic_id": topic["id"]}, {}):
        r = await u.post("/api/v1/ai/ask", json={"question": "optimize", **extra})
        assert r.status_code == 200, r.text
    assert searched == [f"{topic['title']}: optimize", "optimize"]
