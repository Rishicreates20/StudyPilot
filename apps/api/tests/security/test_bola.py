"""Cross-user (BOLA) isolation: every object a user owns must be invisible and immutable to another user.
Foreign objects answer 404 (same as missing), never 403, so ids can't be probed."""

import pytest

from tests.conftest import drain_jobs

pytestmark = pytest.mark.db


async def _owner_world(u):
    goal = (await u.post("/api/v1/goals", json={"title": "Chemistry"})).json()
    job = (await u.post("/api/v1/roadmaps/generate", json={"goal_id": goal["id"]})).json()
    await drain_jobs()
    rid = (await u.get(f"/api/v1/jobs/{job['job_id']}")).json()["result"]["roadmap_id"]
    rm = (await u.post(f"/api/v1/roadmaps/{rid}/activate")).json()
    topic = rm["modules"][0]["topics"][0]
    lesson = (await u.post("/api/v1/lessons/generate", json={"topic_id": topic["id"]})).json()
    quiz = (await u.post("/api/v1/assessments/generate", json={"topic_id": topic["id"], "question_count": 2})).json()
    attempt = (await u.post(f"/api/v1/assessments/{quiz['id']}/attempts")).json()
    doc = (await u.post("/api/v1/documents/text", json={"title": "Secret notes",
                                                        "text": "Owner private notes about acids " * 10})).json()
    await drain_jobs()
    card = (await u.post("/api/v1/flashcards", json={"front": "Q?", "back": "A"})).json()
    export = (await u.post("/api/v1/exports", json={"export_type": "roadmap", "goal_id": goal["id"],
                                                    "format": "markdown"})).json()
    await drain_jobs()
    return {"goal": goal, "roadmap": rm, "topic": topic, "lesson": lesson, "quiz": quiz, "attempt": attempt,
            "doc": doc["document"], "card": card, "export": export, "job": job}


async def test_cross_user_reads_and_writes_are_404(make_user):
    owner, attacker = make_user(), make_user()
    w = await _owner_world(owner)
    reads = [
        f"/api/v1/goals/{w['goal']['id']}",
        f"/api/v1/goals/{w['goal']['id']}/roadmap",
        f"/api/v1/goals/{w['goal']['id']}/roadmaps",
        f"/api/v1/goals/{w['goal']['id']}/mastery",
        f"/api/v1/roadmaps/{w['roadmap']['id']}",
        f"/api/v1/topics/{w['topic']['id']}",
        f"/api/v1/topics/{w['topic']['id']}/lesson",
        f"/api/v1/lessons/{w['lesson']['id']}",
        f"/api/v1/assessments/{w['quiz']['id']}",
        f"/api/v1/attempts/{w['attempt']['attempt_id']}",
        f"/api/v1/documents/{w['doc']['id']}",
        f"/api/v1/documents/{w['doc']['id']}/status",
        f"/api/v1/documents/{w['doc']['id']}/download",
        f"/api/v1/flashcards/{w['card']['id']}",
        f"/api/v1/flashcards/{w['card']['id']}/reviews",
        f"/api/v1/exports/{w['export']['id']}",
        f"/api/v1/jobs/{w['job']['job_id']}",
        f"/api/v1/analytics/goals/{w['goal']['id']}",
    ]
    for url in reads:
        r = await attacker.get(url)
        assert r.status_code == 404, (url, r.status_code, r.text)
        assert r.json()["success"] is False

    writes = [
        ("patch", f"/api/v1/goals/{w['goal']['id']}", {"title": "pwned"}),
        ("delete", f"/api/v1/goals/{w['goal']['id']}", None),
        ("post", f"/api/v1/roadmaps/{w['roadmap']['id']}/activate", None),
        ("patch", f"/api/v1/topics/{w['topic']['id']}/progress", {"status": "completed"}),
        ("post", "/api/v1/lessons/generate", {"topic_id": w["topic"]["id"]}),
        ("post", "/api/v1/assessments/generate", {"topic_id": w["topic"]["id"]}),
        ("post", f"/api/v1/assessments/{w['quiz']['id']}/attempts", None),
        ("post", f"/api/v1/assessments/{w['quiz']['id']}/submit", {"responses": []}),
        ("patch", f"/api/v1/documents/{w['doc']['id']}", {"title": "pwned"}),
        ("delete", f"/api/v1/documents/{w['doc']['id']}", None),
        ("post", f"/api/v1/flashcards/{w['card']['id']}/review", {"rating": "easy"}),
        ("delete", f"/api/v1/flashcards/{w['card']['id']}", None),
        ("post", "/api/v1/exports", {"export_type": "roadmap", "goal_id": w["goal"]["id"]}),
        ("post", "/api/v1/ai/ask", {"question": "What is in the notes?", "document_ids": [w["doc"]["id"]]}),
        ("post", "/api/v1/flashcards/generate", {"document_id": w["doc"]["id"]}),
        ("post", "/api/v1/study-sessions", {"activity_type": "lesson", "topic_id": w["topic"]["id"],
                                            "started_at": "2026-12-01T10:00:00Z",
                                            "ended_at": "2026-12-01T10:10:00Z"}),
    ]
    for method, url, body in writes:
        r = await getattr(attacker, method)(url, **({"json": body} if body is not None else {}))
        assert r.status_code == 404, (method, url, r.status_code, r.text)

    # Owner's data is untouched.
    assert (await owner.get(f"/api/v1/goals/{w['goal']['id']}")).json()["title"] == "Chemistry"
    assert (await owner.get(f"/api/v1/documents/{w['doc']['id']}")).status_code == 200


async def test_lists_and_search_never_include_other_users(make_user):
    owner, other = make_user(), make_user()
    w = await _owner_world(owner)
    for url in ("/api/v1/goals", "/api/v1/documents", "/api/v1/notifications"):
        assert (await other.get(url)).json()["items"] == []
    for url in ("/api/v1/flashcards", "/api/v1/assessments", "/api/v1/exports", "/api/v1/jobs",
                "/api/v1/recommendations"):
        assert (await other.get(url)).json() == []
    # RAG over "all my documents" must not retrieve the owner's chunks.
    r = await other.post("/api/v1/ai/ask", json={"question": "Owner private notes about acids"})
    assert r.status_code == 200
    assert r.json()["citations"] == [] and r.json()["grounded"] is False
    ov = (await other.get("/api/v1/analytics/overview")).json()
    assert ov["has_data"] is False and ov["quizzes_taken"] == 0
    _ = w


async def test_body_cannot_smuggle_user_id(make_user):
    u, victim = make_user(), make_user()
    r = await u.post("/api/v1/goals", json={"title": "x", "user_id": str(victim.id)})
    assert r.status_code == 422
    assert r.json()["error"]["details"][0]["field"] == "user_id"
    r = await u.patch("/api/v1/users/me", json={"id": str(victim.id)})
    assert r.status_code == 422
