"""Today's lessons: the plan is seeded at the learner's pace, + adds the next lessons, and Up next follows it."""

from datetime import timedelta

import pytest

from app.modules.today import router as today_router
from tests.integration.test_resources import _topic

pytestmark = pytest.mark.db


async def test_plus_adds_next_lessons_and_up_next_moves_on(make_user):
    u = make_user()
    goal, first = await _topic(u, "Java")

    plan = (await u.get("/api/v1/today")).json()
    assert [i["topic_id"] for i in plan["items"]] == [first["id"]]
    assert plan["items"][0]["source"] == "auto" and plan["lessons_per_day"] == 1 and plan["pace_days_observed"] == 0
    assert plan["can_add"] >= 2

    # + two lessons at once: the next ones in roadmap order, not already on the plan.
    r = await u.post("/api/v1/today/lessons", json={"count": 2})
    assert r.status_code == 200, r.text
    plan = r.json()
    assert len(plan["items"]) == 3 and len({i["topic_id"] for i in plan["items"]}) == 3
    assert [i["source"] for i in plan["items"]] == ["auto", "added", "added"]
    second = plan["items"][1]["topic_id"]

    # Finish the first: Up next moves to the next lesson on today's plan.
    assert (await u.patch(f"/api/v1/topics/{first['id']}/progress", json={"status": "completed"})).status_code == 200
    ov = (await u.get("/api/v1/analytics/overview")).json()
    assert ov["up_next"]["topic_id"] == second
    plan = (await u.get("/api/v1/today")).json()
    assert plan["completed"] == 1 and plan["items"][0]["status"] == "completed"

    # A finished lesson stays; an unfinished one can be dropped.
    assert (await u.delete(f"/api/v1/today/lessons/{first['id']}")).status_code == 409
    r = await u.delete(f"/api/v1/today/lessons/{plan['items'][2]['topic_id']}")
    assert r.status_code == 200 and len(r.json()["items"]) == 2


async def test_up_next_jumps_to_a_lesson_opened_out_of_order(make_user):
    """Two lessons in progress at once used to pin Up next on the earlier one forever."""
    u = make_user()
    goal, first = await _topic(u, "Physics")
    plan = (await u.post("/api/v1/today/lessons", json={"count": 1})).json()
    nxt = plan["items"][1]["topic_id"]
    # Opening the next lesson marks it in progress while the first is still in progress.
    await u.patch(f"/api/v1/topics/{nxt}/progress", json={"status": "active"})
    await u.delete(f"/api/v1/today/lessons/{first['id']}")
    ov = (await u.get("/api/v1/analytics/overview")).json()
    assert ov["up_next"]["topic_id"] == nxt


async def test_pace_is_learned_from_past_plans(make_user, monkeypatch):
    u = make_user()
    await _topic(u, "Chemistry")
    real = today_router.local_today
    day0 = None

    async def shifted(db, uid, _days=[0]):  # type: ignore[no-untyped-def]
        return (await real(db, uid)) + timedelta(days=_days[0])

    # Day 0: plan 3 lessons (1 seeded + 2 added).
    monkeypatch.setattr(today_router, "local_today", shifted)
    day0 = (await u.get("/api/v1/today")).json()
    assert len(day0["items"]) == 1
    assert len((await u.post("/api/v1/today/lessons", json={"count": 2})).json()["items"]) == 3

    # Next day: the plan starts with 3 lessons, because that's what this learner takes on.
    shifted.__defaults__[0][0] = 1  # type: ignore[index]
    nxt = (await u.get("/api/v1/today")).json()
    assert nxt["lessons_per_day"] == 3 and nxt["pace_days_observed"] == 1
    assert len(nxt["items"]) == 3 and all(i["source"] == "auto" for i in nxt["items"])


async def test_nothing_to_add_and_ownership(make_user):
    u, other = make_user(), make_user()
    r = await u.post("/api/v1/today/lessons", json={"count": 1})
    assert r.status_code == 409 and r.json()["error"]["code"] == "NO_ACTIVE_ROADMAP"
    assert (await u.get("/api/v1/today")).json()["items"] == []
    goal, _ = await _topic(u, "Maths")
    r = await other.post("/api/v1/today/lessons", json={"count": 1, "goal_id": goal["id"]})
    assert r.status_code == 404
    r = await u.post("/api/v1/today/lessons", json={"count": 9})
    assert r.status_code == 422
