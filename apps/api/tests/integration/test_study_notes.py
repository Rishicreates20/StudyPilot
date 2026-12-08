"""Interactive study notes: sections open instantly, each is written once on demand, practice questions and
revised marks are saved, and nobody else can read the guide."""

import pytest

from tests.conftest import drain_jobs

pytestmark = pytest.mark.db

TEXT = "\n\n".join(
    f"{h}\n\n" + " ".join(f"{h} fact {i}: the module ratio is {i} mm and the pitch is {i * 3} mm." for i in range(140))
    for h in ("GEAR DRIVES", "BELT DRIVES", "CHAIN DRIVES")
)


async def _doc(u) -> str:
    r = await u.post("/api/v1/documents/text", json={"title": "Transmission of Motion", "text": TEXT})
    assert r.status_code == 202, r.text
    doc_id = r.json()["document"]["id"] if "document" in r.json() else r.json()["id"]
    await drain_jobs()
    assert (await u.get(f"/api/v1/documents/{doc_id}")).json()["status"] == "ready"
    return doc_id


async def test_study_guide_flow(make_user):
    u = make_user()
    doc_id = await _doc(u)

    g = (await u.get(f"/api/v1/documents/{doc_id}/study")).json()
    assert g["title"] == "Transmission of Motion" and g["page_unit"] == "page"
    assert len(g["sections"]) >= 2 and all(s["status"] == "pending" and s["notes"] is None for s in g["sections"])
    assert g["progress"] == {"answers": {}, "revised": []}
    sid = g["sections"][0]["id"]

    r = await u.post(f"/api/v1/documents/{doc_id}/study/sections/{sid}")
    assert r.status_code == 200, r.text
    sec = r.json()
    n = sec["notes"]
    assert sec["status"] == "ready" and n["summary"] and len(n["key_points"]) >= 2
    assert [q["level"] for q in n["questions"]] == [1, 2, 3]
    assert all(len(q["options"]) == 4 and 0 <= q["answer_index"] <= 3 for q in n["questions"])
    # Options are shuffled per question, so the fake provider's "always first" answer moves around.
    q0 = n["questions"][0]
    assert q0["options"][q0["answer_index"]].startswith("Right answer")

    # Opening it again costs nothing and returns the same notes.
    again = (await u.post(f"/api/v1/documents/{doc_id}/study/sections/{sid}")).json()
    assert again["notes"]["questions"][0]["id"] == q0["id"]
    g = (await u.get(f"/api/v1/documents/{doc_id}/study")).json()
    assert g["sections"][0]["status"] == "ready" and g["sections"][1]["status"] == "pending"

    # More questions are appended, never duplicated.
    r = await u.post(f"/api/v1/documents/{doc_id}/study/sections/{sid}/questions", json={"count": 3})
    assert r.status_code == 200, r.text
    qs = r.json()["notes"]["questions"]
    assert len(qs) == 6 and len({q["id"] for q in qs}) == 6
    # Questions on a section that hasn't been written yet are refused.
    other = g["sections"][1]["id"]
    assert (await u.post(f"/api/v1/documents/{doc_id}/study/sections/{other}/questions")).status_code == 409

    # Progress: answers and revised marks are saved and returned with the guide.
    r = await u.patch(f"/api/v1/documents/{doc_id}/study/progress",
                      json={"answer": {"question_id": q0["id"], "choice": 2},
                            "revised": {"section_id": sid, "done": True}})
    assert r.status_code == 200, r.text
    assert r.json() == {"answers": {q0["id"]: 2}, "revised": [sid]}
    r = await u.patch(f"/api/v1/documents/{doc_id}/study/progress",
                      json={"revised": {"section_id": sid, "done": False}})
    assert r.json()["revised"] == []
    g = (await u.get(f"/api/v1/documents/{doc_id}/study")).json()
    assert g["progress"]["answers"] == {q0["id"]: 2}
    assert (await u.patch(f"/api/v1/documents/{doc_id}/study/progress",
                          json={"revised": {"section_id": "s999", "done": True}})).status_code == 404
    assert (await u.post(f"/api/v1/documents/{doc_id}/study/sections/s999")).status_code == 404

    # Rewrite replaces the notes.
    assert (await u.post(f"/api/v1/documents/{doc_id}/study/sections/{sid}?rewrite=true")).json()["notes"]["questions"]

    # Another learner can't see or write this guide.
    other_user = make_user()
    assert (await other_user.get(f"/api/v1/documents/{doc_id}/study")).status_code == 404
    assert (await other_user.post(f"/api/v1/documents/{doc_id}/study/sections/{sid}")).status_code == 404

    # Deleting the document removes its guide.
    assert (await u.delete(f"/api/v1/documents/{doc_id}")).status_code == 204
    assert (await u.get(f"/api/v1/documents/{doc_id}/study")).status_code == 404
