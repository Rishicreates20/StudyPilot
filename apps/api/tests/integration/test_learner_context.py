"""The profile saved at onboarding reaches every generator without the learner restating it."""

import pytest

from app.ai.provider import FakeProvider
from tests.conftest import drain_jobs
from tests.integration.test_learning_flow import _goal_with_active_roadmap
from tests.integration.test_study_notes import _doc

pytestmark = pytest.mark.db

PROFILE = {"learning_context": {
    "status": "employee", "exam_or_certification": "Tata Steel Apprenticeship Exam", "target_company": "Tata Steel",
    "role_or_apprenticeship": "Fitter trade apprentice", "learning_goals": "", "preferred_subjects": ["Workshop maths"],
    "skill_level": "intermediate",
}}


async def test_profile_reaches_every_generator(make_user, monkeypatch):
    seen: dict[str, str] = {}
    original = FakeProvider.complete_json

    async def spy(self, req):
        seen[req.schema_name.split(".")[0]] = req.user
        return await original(self, req)

    monkeypatch.setattr(FakeProvider, "complete_json", spy)
    u = make_user()
    r = await u.patch("/api/v1/users/me", json={"preferences": PROFILE, "onboarding_completed": True})
    assert r.status_code == 200, r.text

    _goal, roadmap = await _goal_with_active_roadmap(u)
    topic = roadmap["modules"][0]["topics"][0]
    lesson = (await u.post("/api/v1/lessons/generate", json={"topic_id": topic["id"]})).json()
    assert (await u.post("/api/v1/assessments/generate", json={"topic_id": topic["id"], "question_count": 3})
            ).status_code in (200, 201)
    assert (await u.post("/api/v1/flashcards/generate", json={"lesson_id": lesson["id"], "count": 3})
            ).status_code in (200, 201)
    doc_id = await _doc(u)
    sid = (await u.get(f"/api/v1/documents/{doc_id}/study")).json()["sections"][0]["id"]
    assert (await u.post(f"/api/v1/documents/{doc_id}/study/sections/{sid}")).status_code == 200
    assert (await u.post(f"/api/v1/documents/{doc_id}/study/sections/{sid}/questions",
                         json={"count": 3})).status_code == 200
    assert (await u.post("/api/v1/ai/ask", json={"question": "What is the module ratio?"})).status_code == 200
    await drain_jobs()

    wanted = {"roadmap", "lesson", "quiz", "flashcards", "study_section", "study_questions", "rag_answer"}
    names = set(seen)
    missing = {w for w in wanted if not any(n.startswith(w) for n in names)}
    assert not missing, f"no generation seen for {missing}; saw {names}"
    for name, user_prompt in seen.items():
        if any(name.startswith(w) for w in wanted):
            assert "Tata Steel Apprenticeship Exam" in user_prompt and "Fitter trade apprentice" in user_prompt, name
            assert "Self-reported skill level: intermediate" in user_prompt, name
