"""Streaks, missed-question review cards, daily reminders and share cards."""

from datetime import UTC, datetime, timedelta

import pytest

from tests.integration.test_learning_flow import _goal_with_active_roadmap

pytestmark = pytest.mark.db


async def _quiz_with_misses(u, topic_id):
    r = await u.post("/api/v1/assessments/generate", json={"topic_id": topic_id, "question_count": 3})
    assert r.status_code == 201, r.text
    quiz = r.json()
    # The fake provider's correct option is "b": answer the first question wrong.
    wrong = [{"question_id": q["id"], "answer": {"option_id": "a" if i == 0 else "b"}}
             for i, q in enumerate(quiz["questions"])]
    return quiz, wrong


async def test_missed_questions_become_review_cards(make_user):
    u = make_user()
    _, roadmap = await _goal_with_active_roadmap(u)
    topic = roadmap["modules"][0]["topics"][0]
    quiz, wrong = await _quiz_with_misses(u, topic["id"])

    res = (await u.post(f"/api/v1/assessments/{quiz['id']}/submit", json={"responses": wrong})).json()
    assert res["review_cards_added"] == 1
    due = (await u.get("/api/v1/flashcards/due")).json()
    missed = [c for c in due["items"] if c["origin"] == "quiz_miss"]
    assert len(missed) == 1
    card = missed[0]
    assert card["deck"] == "Missed questions" and card["topic_id"] == topic["id"]
    assert quiz["questions"][0]["prompt"] in card["front"] and "\nA. " in card["front"]
    assert card["back"].startswith("Answer: B.")

    # Review it so it's scheduled into the future, then miss the same question again on a retake:
    # the existing card comes back due now instead of a duplicate being made.
    r = await u.post(f"/api/v1/flashcards/{card['id']}/review", json={"rating": "good"})
    assert r.status_code == 200, r.text
    assert datetime.fromisoformat(r.json()["card"]["due_at"]) > datetime.now(UTC)
    res = (await u.post(f"/api/v1/assessments/{quiz['id']}/submit", json={"responses": wrong})).json()
    assert res["review_cards_added"] == 1
    due = (await u.get("/api/v1/flashcards/due")).json()
    missed = [c for c in due["items"] if c["origin"] == "quiz_miss"]
    assert [c["id"] for c in missed] == [card["id"]]

    # Learners can turn it off.
    prefs = (await u.get("/api/v1/users/me")).json()["preferences"]
    assert prefs["review_missed_questions"] is True
    await u.patch("/api/v1/users/me", json={"preferences": {**prefs, "review_missed_questions": False}})
    quiz2, wrong2 = await _quiz_with_misses(u, topic["id"])
    res = (await u.post(f"/api/v1/assessments/{quiz2['id']}/submit", json={"responses": wrong2})).json()
    assert res["review_cards_added"] == 0


async def test_streak_counts_best_and_today(make_user):
    u = make_user()
    now = datetime.now(UTC)
    # Studied 3 days in a row a week ago, then yesterday only (today not yet).
    for days_ago in (9, 8, 7, 1):
        start = now - timedelta(days=days_ago)
        r = await u.post("/api/v1/study-sessions", json={
            "activity_type": "lesson", "started_at": start.isoformat(),
            "ended_at": (start + timedelta(minutes=10)).isoformat()})
        assert r.status_code == 201, r.text
    o = (await u.get("/api/v1/analytics/overview")).json()
    assert o["streak_days"] == 1 and o["best_streak_days"] == 3 and o["studied_today"] is False
    await u.post("/api/v1/study-sessions", json={
        "activity_type": "lesson", "started_at": (now - timedelta(minutes=5)).isoformat(), "ended_at": now.isoformat()})
    o = (await u.get("/api/v1/analytics/overview")).json()
    assert o["streak_days"] == 2 and o["studied_today"] is True


async def test_reminder_cron(make_user, client, monkeypatch):
    from app.core.config import get_settings
    from app.modules.engagement import reminders

    settings = get_settings()
    # No secret configured: the endpoint refuses to run.
    monkeypatch.setattr(settings, "cron_secret", type(settings.cron_secret)(""))
    assert (await client.post("/api/v1/cron/reminders")).status_code == 503
    monkeypatch.setattr(settings, "cron_secret", type(settings.cron_secret)("s3cret-cron-value-123"))
    assert (await client.post("/api/v1/cron/reminders", headers={"Authorization": "Bearer nope"})).status_code == 401

    u = make_user()
    goal, _ = await _goal_with_active_roadmap(u)
    await u.patch("/api/v1/users/me", json={"display_name": "Asha Rao", "timezone": "UTC", "preferences": {
        "reminders": {"enabled": True, "time": "00:00", "days": ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]}}})
    sent: list = []

    async def fake_send(msg):
        sent.append(msg)
        return "id"

    monkeypatch.setattr(reminders, "send_email", fake_send)
    monkeypatch.setattr(reminders, "email_enabled", lambda s=None: True)
    monkeypatch.setattr(settings, "reminder_window_hours", 24)
    auth = {"Authorization": "Bearer s3cret-cron-value-123"}
    r = await client.post("/api/v1/cron/reminders", headers=auth)
    assert r.status_code == 200, r.text
    mine = [m for m in sent if m.to.startswith(u.id.hex[:8])]
    assert len(mine) == 1
    msg = mine[0]
    assert msg.subject.startswith("30 min of Data Structures today?") or "min of Data Structures today?" in msg.subject
    assert "Hi Asha," in msg.text and "List-Unsubscribe" in msg.headers
    notes = (await u.get("/api/v1/notifications")).json()["items"]
    assert any(n["kind"] == "reminder" for n in notes)

    # Idempotent: a second run the same day sends nothing more to this learner.
    await client.get("/api/v1/cron/reminders", headers=auth)
    assert len([m for m in sent if m.to.startswith(u.id.hex[:8])]) == 1

    # Unsubscribe: GET only shows a confirmation; POST turns reminders off.
    from urllib.parse import parse_qs, urlsplit
    q = parse_qs(urlsplit(reminders.unsubscribe_url(u.id)).query)
    r = await client.get("/api/v1/reminders/unsubscribe", params={"u": q["u"][0], "t": q["t"][0]})
    assert r.status_code == 200 and "<form" in r.text
    assert (await u.get("/api/v1/users/me")).json()["preferences"]["reminders"]["enabled"] is True
    bad = await client.post("/api/v1/reminders/unsubscribe", params={"u": q["u"][0], "t": "x" * 32})
    assert "not valid" in bad.text
    r = await client.post("/api/v1/reminders/unsubscribe", params={"u": q["u"][0], "t": q["t"][0]})
    assert "Reminders off" in r.text
    assert (await u.get("/api/v1/users/me")).json()["preferences"]["reminders"]["enabled"] is False


async def test_reminder_skips_learners_who_studied(make_user, client, monkeypatch):
    from app.core.config import get_settings
    from app.modules.engagement import reminders

    settings = get_settings()
    monkeypatch.setattr(settings, "reminder_window_hours", 24)
    monkeypatch.setattr(reminders, "email_enabled", lambda s=None: False)
    u = make_user()
    await u.patch("/api/v1/users/me", json={"timezone": "UTC", "preferences": {
        "reminders": {"enabled": True, "time": "00:00", "days": []}}})
    now = datetime.now(UTC)
    await u.post("/api/v1/study-sessions", json={
        "activity_type": "lesson", "started_at": (now - timedelta(minutes=1)).isoformat(), "ended_at": now.isoformat()})
    await reminders.run_reminders()
    notes = (await u.get("/api/v1/notifications")).json()["items"]
    assert not any(n["kind"] == "reminder" for n in notes)


def test_reminder_due_window():
    from app.modules.engagement.reminders import reminder_due

    prefs = {"reminders": {"enabled": True, "time": "19:00", "days": ["wed"]}}
    wed_1930_ist = datetime(2026, 12, 2, 14, 0, tzinfo=UTC)  # Wednesday 19:30 in Asia/Kolkata
    assert reminder_due(prefs, "Asia/Kolkata", wed_1930_ist, 4) == wed_1930_ist.date()
    assert reminder_due(prefs, "Asia/Kolkata", wed_1930_ist - timedelta(hours=1), 4) is None  # 18:30, too early
    assert reminder_due(prefs, "Asia/Kolkata", wed_1930_ist + timedelta(hours=4), 4) is None  # window passed
    assert reminder_due(prefs, "Asia/Kolkata", wed_1930_ist + timedelta(days=1), 4) is None  # Thursday
    assert reminder_due({"reminders": {"enabled": False}}, "UTC", wed_1930_ist, 4) is None


def test_compose_copy():
    from app.modules.engagement.reminders import ReminderContext, compose

    t, b = compose(ReminderContext(first_name="Ravi", streak_days=5, minutes=10, goal_title="Java",
                                   topic_title="Loops", topic_id=None, cards_due=3))
    assert t == "Keep your 5-day streak: 10 min of Java today?"
    assert b == "Next up: Loops. 3 review cards waiting."
    t, _ = compose(ReminderContext(first_name=None, streak_days=0, minutes=10, goal_title="Java",
                                   topic_title=None, topic_id=None, cards_due=0))
    assert t == "10 min of Java today?"


async def test_share_card(make_user, client):
    u = make_user()
    other = make_user()
    goal, roadmap = await _goal_with_active_roadmap(u)
    await u.patch("/api/v1/users/me", json={"display_name": "Asha Rao"})
    topic = roadmap["modules"][0]["topics"][0]
    await u.patch(f"/api/v1/topics/{topic['id']}/progress", json={"status": "completed"})

    # Only the owner can share their goal.
    assert (await other.post("/api/v1/share-links", json={"goal_id": goal["id"]})).status_code == 404
    r = await u.post("/api/v1/share-links", json={"goal_id": goal["id"]})
    assert r.status_code == 201, r.text
    link = r.json()
    assert link["url"].endswith(f"/s/{link['token']}") and len(link["token"]) >= 16
    again = (await u.post("/api/v1/share-links", json={"goal_id": goal["id"], "show_name": False})).json()
    assert again["id"] == link["id"] and again["show_name"] is False

    card = (await client.get(f"/api/v1/public/share/{link['token']}")).json()
    assert card["goal_title"] == "Data Structures" and card["learner_name"] is None
    assert card["topics_completed"] == 1 and card["topics_total"] >= 2 and card["progress_percent"] > 0
    assert card["modules"][0]["topics_completed"] == 1
    assert "email" not in card

    await u.post("/api/v1/share-links", json={"goal_id": goal["id"], "show_name": True})
    card = (await client.get(f"/api/v1/public/share/{link['token']}")).json()
    assert card["learner_name"] == "Asha"
    assert (await u.get("/api/v1/share-links")).json()[0]["view_count"] == 2

    # Other users can't revoke it; the owner can, and the public card disappears.
    assert (await other.delete(f"/api/v1/share-links/{link['id']}")).status_code == 404
    assert (await u.delete(f"/api/v1/share-links/{link['id']}")).status_code == 204
    assert (await client.get(f"/api/v1/public/share/{link['token']}")).status_code == 404
    assert (await client.get("/api/v1/public/share/not-a-token")).status_code == 404
