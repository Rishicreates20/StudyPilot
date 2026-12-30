"""End-to-end learner journey against a real Postgres + pgvector, with the deterministic fake AI provider."""

import pytest

from app.ai import fake_outputs
from app.ai.provider import FakeProvider
from tests.conftest import drain_jobs
from tests.integration.test_study_notes import _doc

pytestmark = pytest.mark.db


async def test_no_cards_left_to_write_is_not_an_error(make_user, monkeypatch):
    """The AI may answer with no cards when the learner has them all; that is said plainly, not retried as a failure."""
    u = make_user()
    _goal, roadmap = await _goal_with_active_roadmap(u)
    topic_id = roadmap["modules"][0]["topics"][0]["id"]
    assert (await u.post("/api/v1/lessons/generate", json={"topic_id": topic_id})).status_code in (200, 201)
    ask = {"topic_id": topic_id, "count": 3}
    for has_cards, message in ((False, "anything here to make flashcards from"), (True, "You already have cards")):
        if has_cards:
            assert (await u.post("/api/v1/flashcards/generate", json=ask)).status_code == 201
        with monkeypatch.context() as m:
            m.setitem(fake_outputs._RENDERERS, "flashcards.3", lambda ctx: {"cards": []})
            r = await u.post("/api/v1/flashcards/generate", json=ask)
        assert r.status_code == 409 and r.json()["error"]["code"] == "NO_NEW_CARDS", r.text
        assert message in r.json()["error"]["message"]


async def _goal_with_active_roadmap(u):
    r = await u.post("/api/v1/goals", json={"title": "Data Structures", "daily_minutes": 60,
                                            "target_outcome": "Pass interviews"})
    assert r.status_code == 201, r.text
    goal = r.json()
    r = await u.post("/api/v1/roadmaps/generate", json={"goal_id": goal["id"]})
    assert r.status_code == 202, r.text
    job_id = r.json()["job_id"]
    assert await drain_jobs() == ["completed"]
    job = (await u.get(f"/api/v1/jobs/{job_id}")).json()
    assert job["status"] == "completed" and job["progress"] == 100
    rid = job["result"]["roadmap_id"]
    r = await u.post(f"/api/v1/roadmaps/{rid}/activate")
    assert r.status_code == 200, r.text
    return goal, r.json()


async def test_profile_roundtrip(make_user):
    u = make_user()
    r = await u.get("/api/v1/users/me")
    assert r.status_code == 200
    assert r.json()["preferred_language"] == "en" and r.json()["theme"] == "system"
    r = await u.patch("/api/v1/users/me", json={
        "display_name": "Asha", "preferred_language": "or", "daily_minutes": 45, "theme": "dark",
        "preferences": {"reminders": {"enabled": True, "time": "19:30", "days": ["mon", "wed"]}},
        "onboarding_completed": True})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["preferred_language"] == "or" and body["preferences"]["reminders"]["days"] == ["mon", "wed"]
    assert body["onboarding_completed_at"] is not None


async def test_goal_crud_and_pagination(make_user):
    u = make_user()
    ids = []
    for i in range(3):
        r = await u.post("/api/v1/goals", json={"title": f"Goal {i}", "daily_minutes": 30})
        ids.append(r.json()["id"])
        assert r.json()["plan_days"] == 30  # same rule as the MinutesPicker before a roadmap exists
    r = await u.get("/api/v1/goals", params={"limit": 2})
    page = r.json()
    assert len(page["items"]) == 2 and page["next_cursor"]
    r2 = await u.get("/api/v1/goals", params={"limit": 2, "cursor": page["next_cursor"]})
    assert len(r2.json()["items"]) == 1 and r2.json()["next_cursor"] is None
    r = await u.patch(f"/api/v1/goals/{ids[0]}", json={"status": "paused"})
    assert r.json()["status"] == "paused"
    assert (await u.delete(f"/api/v1/goals/{ids[0]}")).status_code == 204
    assert (await u.get(f"/api/v1/goals/{ids[0]}")).status_code == 404


async def test_full_learning_loop(make_user):
    u = make_user()
    goal, roadmap = await _goal_with_active_roadmap(u)
    assert roadmap["status"] == "active" and roadmap["version"] == 1
    topics = [t for m in roadmap["modules"] for t in m["topics"]]
    assert topics[0]["status"] == "active"
    assert topics[1]["prerequisites"] == [topics[0]["id"]]
    assert roadmap["plan_days"] == 2  # 120 planned minutes at 60/day
    topic = topics[0]

    # Lesson (versioned, cached unless regenerate)
    r = await u.post("/api/v1/lessons/generate", json={"topic_id": topic["id"], "mode": "simpler"})
    assert r.status_code == 201, r.text
    lesson = r.json()
    assert lesson["version"] == 1 and lesson["content"]["sections"] and lesson["generation"]["provider"] == "fake"
    again = await u.post("/api/v1/lessons/generate", json={"topic_id": topic["id"], "mode": "simpler"})
    assert again.json()["id"] == lesson["id"]
    regen = await u.post("/api/v1/lessons/generate", json={"topic_id": topic["id"], "mode": "simpler",
                                                           "regenerate": True})
    assert regen.json()["version"] == 2
    assert (await u.get(f"/api/v1/topics/{topic['id']}/lesson", params={"mode": "simpler"})).json()["version"] == 2

    # Quiz: generate (redacted), submit, mastery and next step
    r = await u.post("/api/v1/assessments/generate", json={"topic_id": topic["id"], "question_count": 3,
                                                           "question_types": ["mcq", "true_false", "short_answer"]})
    assert r.status_code == 201, r.text
    quiz = r.json()
    qs = quiz["questions"]
    assert len(qs) == 3
    responses = []
    for q in qs:
        if q["type"] == "mcq":
            responses.append({"question_id": q["id"], "answer": {"option_id": "b"}})
        elif q["type"] == "true_false":
            responses.append({"question_id": q["id"], "answer": {"value": True}})
        else:
            responses.append({"question_id": q["id"], "answer": {"text": "it is the key idea"}})
    r = await u.post(f"/api/v1/assessments/{quiz['id']}/submit", json={"responses": responses})
    assert r.status_code == 200, r.text
    result = r.json()
    assert result["score"] == 100 and result["correct_count"] == 3
    assert all(x["explanation"] for x in result["results"])
    assert result["mastery"]["mastery_score"] == 50 and result["mastery"]["band"] == "developing"
    assert result["next_step"]["action"] in ("revise_topic", "continue_topic", "take_quiz", "start_topic")

    # Second quiz with one wrong answer
    r = await u.post("/api/v1/assessments/generate", json={"topic_id": topic["id"], "question_count": 3})
    quiz2 = r.json()
    wrong = [{"question_id": q["id"], "answer": {"option_id": "a" if i == 0 else "b"}}
             for i, q in enumerate(quiz2["questions"])]
    res2 = (await u.post(f"/api/v1/assessments/{quiz2['id']}/submit", json={"responses": wrong})).json()
    assert round(res2["score"], 2) == 66.67 and res2["review_cards_added"] == 1
    assert res2["weak_concepts"] and res2["weak_concepts"][0]["missed"] == 1
    assert 80 < res2["mastery"]["mastery_score"] < 85

    mastery = (await u.get(f"/api/v1/goals/{goal['id']}/mastery")).json()
    assert mastery[0]["band"] == "competent" and mastery[1]["band"] == "not-assessed"

    # Progress + study session feed analytics
    r = await u.patch(f"/api/v1/topics/{topic['id']}/progress", json={"status": "completed"})
    assert r.json()["status"] == "completed"
    nxt = (await u.get(f"/api/v1/topics/{topics[1]['id']}")).json()
    assert nxt["status"] == "active"
    from datetime import UTC, datetime, timedelta
    end = datetime.now(UTC)
    r = await u.post("/api/v1/study-sessions", json={"activity_type": "lesson", "topic_id": topic["id"],
                                                     "started_at": (end - timedelta(minutes=25)).isoformat(),
                                                     "ended_at": end.isoformat()})
    assert r.status_code == 201, r.text
    assert r.json()["duration_seconds"] == 1500
    overlap = await u.post("/api/v1/study-sessions", json={"activity_type": "lesson",
                                                           "started_at": (end - timedelta(minutes=5)).isoformat(),
                                                           "ended_at": end.isoformat()})
    assert overlap.status_code == 422

    ov = (await u.get("/api/v1/analytics/overview")).json()
    assert ov["has_data"] and ov["active_goals"] == 1
    assert ov["study_minutes_today"] == 25 and ov["streak_days"] == 1
    assert ov["quizzes_taken"] == 2 and ov["lessons_completed"] == 1 and ov["topics_total"] == 4
    assert ov["mastery"]["competent"] == 1 and ov["mastery"]["not_assessed"] == 3
    assert ov["up_next"]["topic_id"] == topics[1]["id"]
    gp = (await u.get(f"/api/v1/analytics/goals/{goal['id']}")).json()
    assert gp["progress_percent"] == 25 and gp["minutes_studied"] == 25

    # Flashcards from the lesson, review, due queue
    r = await u.post("/api/v1/flashcards/generate", json={"lesson_id": lesson["id"], "count": 4})
    assert r.status_code == 201, r.text
    cards = r.json()
    assert len(cards) == 4 and cards[0]["next_intervals"]["again"] == "< 1 hr"
    due = (await u.get("/api/v1/flashcards/due")).json()
    assert due["new_count"] == 5  # 4 lesson cards + 1 from the question missed in the second quiz
    r = await u.post(f"/api/v1/flashcards/{cards[0]['id']}/review", json={"rating": "good"})
    assert r.status_code == 200, r.text
    assert r.json()["interval_days"] >= 1 and r.json()["card"]["state"] == "review"
    r = await u.post(f"/api/v1/flashcards/{cards[1]['id']}/review", json={"rating": "again"})
    assert r.json()["interval_days"] == 0
    hist = (await u.get(f"/api/v1/flashcards/{cards[0]['id']}/reviews")).json()
    assert len(hist) == 1 and hist[0]["rating"] == "good"
    due = (await u.get("/api/v1/flashcards/due")).json()
    assert due["new_count"] == 3 and cards[0]["id"] not in [c["id"] for c in due["items"]]

    # Asking again adds only new cards, and says so when there are none
    r = await u.post("/api/v1/flashcards/generate", json={"lesson_id": lesson["id"], "count": 6})
    assert r.status_code == 201 and len(r.json()) == 2, r.text
    r = await u.post("/api/v1/flashcards/generate", json={"lesson_id": lesson["id"], "count": 6})
    assert r.status_code == 409 and r.json()["error"]["code"] == "NO_NEW_CARDS", r.text
    assert (await u.get("/api/v1/flashcards/due")).json()["new_count"] == 5

    # Roadmap edit creates a new version and carries progress/mastery over
    rm = (await u.get(f"/api/v1/goals/{goal['id']}/roadmap")).json()
    edit = {"title": "My edited plan", "modules": [
        {"title": m["title"], "topics": [
            {"id": t["id"], "title": t["title"], "objective": t["objective"],
             "estimated_minutes": t["estimated_minutes"], "prerequisites": t["prerequisites"]}
            for t in m["topics"]]} for m in rm["modules"]]}
    edit["modules"][0]["topics"].append({"key": "extra", "title": "Extra practice", "estimated_minutes": 20,
                                         "prerequisites": [topic["id"]]})
    r = await u.patch(f"/api/v1/roadmaps/{rm['id']}", json=edit)
    assert r.status_code == 201, r.text
    v2 = r.json()
    assert v2["version"] == 2 and v2["status"] == "draft" and v2["generation"]["origin"] == "user_edit"
    first = v2["modules"][0]["topics"][0]
    assert first["status"] == "completed" and first["mastery_band"] == "competent"
    versions = (await u.get(f"/api/v1/goals/{goal['id']}/roadmaps")).json()
    assert [v["version"] for v in versions] == [2, 1]
    cyc = {"title": "Bad", "modules": [{"title": "Module", "topics": [
        {"key": "x", "title": "X topic", "estimated_minutes": 10, "prerequisites": ["y"]},
        {"key": "y", "title": "Y topic", "estimated_minutes": 10, "prerequisites": ["x"]}]}]}
    r = await u.patch(f"/api/v1/roadmaps/{rm['id']}", json=cyc)
    assert r.status_code == 422 and r.json()["error"]["code"] == "ROADMAP_INVALID", r.text

    # Exports (rendered by the worker from persisted data)
    r = await u.post("/api/v1/exports", json={"export_type": "roadmap", "format": "pdf", "goal_id": goal["id"]})
    assert r.status_code == 202, r.text
    exp = r.json()
    r2 = await u.post("/api/v1/exports", json={"export_type": "revision_sheet", "format": "markdown",
                                               "goal_id": goal["id"]})
    r3 = await u.post("/api/v1/exports", json={"export_type": "data_export", "format": "json"})
    assert r2.status_code == 202 and r3.status_code == 202
    assert await drain_jobs() == ["completed", "completed", "completed"]
    done = (await u.get(f"/api/v1/exports/{exp['id']}")).json()
    assert done["status"] == "completed" and done["filename"].endswith(".pdf") and done["download_url"]
    dl = await u.client.get(done["download_url"].replace("http://localhost:8000", ""))
    assert dl.status_code == 200 and dl.content.startswith(b"%PDF")

    notes = (await u.get("/api/v1/notifications")).json()["items"]
    assert any(n["kind"] == "roadmap_ready" for n in notes) and any(n["kind"] == "export_ready" for n in notes)


async def test_idempotent_generation(make_user):
    u = make_user()
    goal, roadmap = await _goal_with_active_roadmap(u)
    tid = roadmap["modules"][0]["topics"][0]["id"]
    h = {"Idempotency-Key": "quiz-key-123456"}
    body = {"topic_id": tid, "question_count": 2}
    a = await u.post("/api/v1/assessments/generate", json=body, headers=h)
    b = await u.post("/api/v1/assessments/generate", json=body, headers=h)
    assert a.status_code == b.status_code == 201 and a.json()["id"] == b.json()["id"]
    c = await u.post("/api/v1/assessments/generate", json={**body, "question_count": 3}, headers=h)
    assert c.status_code == 409 and c.json()["error"]["code"] == "IDEMPOTENCY_KEY_REUSED"


async def test_roadmap_generation_dedupes_and_requires_owned_goal(make_user):
    u = make_user()
    g = (await u.post("/api/v1/goals", json={"title": "Physics"})).json()
    a = await u.post("/api/v1/roadmaps/generate", json={"goal_id": g["id"]})
    b = await u.post("/api/v1/roadmaps/generate", json={"goal_id": g["id"]})
    assert a.json()["job_id"] == b.json()["job_id"]
    await drain_jobs()
    other = make_user()
    r = await other.post("/api/v1/roadmaps/generate", json={"goal_id": g["id"]})
    assert r.status_code == 404


async def test_practising_again_steers_away_from_the_questions_just_answered(make_user, monkeypatch):
    prompts: list[str] = []
    original = FakeProvider.complete_json

    async def spy(self, req):
        if req.schema_name.startswith("quiz"):
            prompts.append(req.user)
        return await original(self, req)

    monkeypatch.setattr(FakeProvider, "complete_json", spy)
    u = make_user()
    _goal, roadmap = await _goal_with_active_roadmap(u)
    topic = roadmap["modules"][0]["topics"][0]
    doc_id, other_id = await _doc(u), await _doc(u)
    for source in ({"topic_id": topic["id"]}, {"document_ids": [doc_id]}):
        prompts.clear()
        first = (await u.post("/api/v1/assessments/generate", json={**source, "question_count": 3})).json()
        again = await u.post("/api/v1/assessments/generate", json={**source, "question_count": 3})
        assert again.status_code == 201 and again.json()["id"] != first["id"]
        asked = [q["prompt"] for q in first["questions"]]
        assert not any(p in prompts[0] for p in asked)
        assert all(p in prompts[1] for p in asked), source

    # Another document's quiz isn't "the same questions".
    prompts.clear()
    await u.post("/api/v1/assessments/generate", json={"document_ids": [other_id], "question_count": 3})
    assert "Avoid repeating" not in prompts[0]


async def test_only_the_newest_questions_are_avoided(make_user, monkeypatch):
    """The prompt has room for 30 earlier questions: they must be the ones the learner saw last."""
    prompts: list[str] = []
    original = FakeProvider.complete_json

    async def spy(self, req):
        result = await original(self, req)
        if req.schema_name.startswith("quiz"):
            prompts.append(req.user)
            result.text = result.text.replace("Question ", f"Round {len(prompts)} question ")
        return result

    monkeypatch.setattr(FakeProvider, "complete_json", spy)
    u = make_user()
    _goal, roadmap = await _goal_with_active_roadmap(u)
    body = {"topic_id": roadmap["modules"][0]["topics"][0]["id"], "question_count": 10}
    for _ in range(5):
        assert (await u.post("/api/v1/assessments/generate", json=body)).status_code == 201
    assert "Round 4 question" in prompts[4] and "Round 2 question" in prompts[4]
    assert "Round 1 question" not in prompts[4]
