"""Playlists, syllabus mapping, study groups and the low-bandwidth preference (blueprint v1.1 P2/P3)."""

import pytest

from tests.integration.test_resources import _curate, _topic

pytestmark = pytest.mark.db


# ------------------------------------------------------------------------------------------------ playlists
async def test_playlist_mixes_items_reorders_and_tracks_done(make_user):
    u, mod = make_user(), make_user().as_moderator()
    goal, topic = await _topic(u, "Optics")
    book = await _curate(mod, title="Ray optics chapter", source_code="ncert_epathshala", resource_type="textbook",
                         canonical_url="https://epathshala.nic.in/optics")

    r = await u.post("/api/v1/playlists", json={"title": "Class 12 Physics - Optics", "goal_id": goal["id"]})
    assert r.status_code == 201, r.text
    pl = r.json()
    assert pl["items"] == [] and pl["goal_id"] == goal["id"]
    pid = pl["id"]

    adds = [
        {"kind": "lesson", "topic_id": topic["id"]},
        {"kind": "resource", "resource_id": book["resource_id"], "note": "Read section 9.3"},
        {"kind": "task", "title": "Solve 10 lens problems", "minutes": 40},
        {"kind": "quiz", "topic_id": topic["id"]},
    ]
    ids = []
    for body in adds:
        r = await u.post(f"/api/v1/playlists/{pid}/items", json=body)
        assert r.status_code == 201, r.text
        ids.append(r.json()["id"])
    detail = (await u.get(f"/api/v1/playlists/{pid}")).json()
    assert [i["category"] for i in detail["items"]] == ["lesson", "reading", "task", "quiz"]
    assert detail["items"][1]["resource"]["resource_id"] == book["resource_id"]
    assert detail["items"][3]["title"].startswith("Topic check: ")
    assert detail["total_minutes"] >= 40 + 10

    # Shape checks.
    assert (await u.post(f"/api/v1/playlists/{pid}/items", json={"kind": "task"})).status_code == 422
    assert (await u.post(f"/api/v1/playlists/{pid}/items", json={"kind": "quiz"})).status_code == 422

    r = await u.put(f"/api/v1/playlists/{pid}/order", json={"item_ids": list(reversed(ids))})
    assert r.status_code == 200, r.text
    assert [i["id"] for i in r.json()["items"]] == list(reversed(ids))
    assert (await u.put(f"/api/v1/playlists/{pid}/order", json={"item_ids": ids[:2]})).status_code == 409

    r = await u.patch(f"/api/v1/playlist-items/{ids[2]}", json={"done": True})
    assert r.status_code == 200 and r.json()["done_at"]
    lst = (await u.get("/api/v1/playlists")).json()
    assert lst[0]["id"] == pid and lst[0]["done_count"] == 1 and lst[0]["item_count"] == 4
    assert lst[0]["categories"] == {"lesson": 1, "reading": 1, "task": 1, "quiz": 1}

    # Another learner can't see or touch it, nor add their own topics to it.
    other = make_user()
    assert (await other.get(f"/api/v1/playlists/{pid}")).status_code == 404
    assert (await other.patch(f"/api/v1/playlist-items/{ids[0]}", json={"done": True})).status_code == 404
    _, other_topic = await _topic(other, "Optics")
    r = await u.post(f"/api/v1/playlists/{pid}/items", json={"kind": "lesson", "topic_id": other_topic["id"]})
    assert r.status_code == 404

    assert (await u.delete(f"/api/v1/playlist-items/{ids[0]}")).status_code == 204
    assert (await u.delete(f"/api/v1/playlists/{pid}")).status_code == 204
    assert (await u.get(f"/api/v1/playlists/{pid}")).status_code == 404


async def test_playlist_from_module(make_user):
    u, mod = make_user(), make_user().as_moderator()
    goal, topic = await _topic(u, "Data Structures")
    book = await _curate(mod, title="Arrays notes", source_code="ncert_epathshala", resource_type="article",
                         canonical_url="https://epathshala.nic.in/arrays")
    await u.post(f"/api/v1/resources/{book['resource_id']}/save",
                 json={"saved": True, "collection_name": "Saved", "topic_id": topic["id"]})
    roadmap = (await u.get(f"/api/v1/goals/{goal['id']}/roadmap")).json()
    module = roadmap["modules"][0]
    r = await u.post("/api/v1/playlists/from-module", json={"module_id": module["id"]})
    assert r.status_code == 201, r.text
    pl = r.json()
    assert pl["title"] == module["title"] and pl["goal_id"] == goal["id"]
    cats = [i["category"] for i in pl["items"]]
    assert cats[:3] == ["lesson", "reading", "quiz"] and cats[-1] == "revision"
    assert cats.count("lesson") == len(module["topics"])


# ------------------------------------------------------------------------------------------------ syllabus
async def test_builtin_and_pasted_syllabus_coverage(make_user):
    u = make_user()
    built = (await u.get("/api/v1/syllabi")).json()
    codes = {s["title"] for s in built if s["built_in"]}
    assert "GATE Computer Science and Information Technology" in codes
    assert all(s["unit_count"] > 5 for s in built if s["built_in"])

    goal, _ = await _topic(u, "Data Structures")
    assert (await u.get(f"/api/v1/goals/{goal['id']}/syllabus")).json()["error"]["code"] == "SYLLABUS_NOT_SET"

    text = ("Semester 3 syllabus\nUnit 1: Data structures: arrays, stacks\n"
            "Unit 2 - Graph theory\n  - shortest paths\nUnit 3: Databases")
    r = await u.post("/api/v1/syllabi", json={"title": "CS201", "exam": "University exam", "text": text})
    assert r.status_code == 201, r.text
    syl = r.json()
    assert [x["title"] for x in syl["units"]] == ["Data structures", "Graph theory", "Databases"]
    assert syl["units"][0]["keywords"] == ["arrays", "stacks"] and syl["units"][1]["keywords"] == ["shortest paths"]
    assert syl["built_in"] is False
    bad = await u.post("/api/v1/syllabi", json={"title": "x", "text": "just one line"})
    assert bad.status_code == 422 and bad.json()["error"]["code"] == "SYLLABUS_UNREADABLE"

    r = await u.put(f"/api/v1/goals/{goal['id']}/syllabus", json={"syllabus_id": syl["id"]})
    assert r.status_code == 200, r.text
    cov = r.json()
    by = {c["unit"]["title"]: c for c in cov["units"]}
    # The fake roadmap's topics are all "Data Structures: part N".
    assert by["Data structures"]["status"] in ("planned", "in_progress") and by["Data structures"]["topics"]
    assert by["Graph theory"]["status"] == "unmatched" and by["Databases"]["status"] == "unmatched"
    assert cov["units_matched"] == 1 and cov["coverage_percent"] == 33 and cov["unplaced_topics"] == []
    assert (await u.get(f"/api/v1/goals/{goal['id']}")).json()["syllabus_id"] == syl["id"]

    # Manual corrections stick.
    t = by["Data structures"]["topics"][0]["topic_id"]
    graph = by["Graph theory"]["unit"]["id"]
    cov = (await u.post(f"/api/v1/goals/{goal['id']}/syllabus/links",
                        json={"unit_id": graph, "topic_id": t, "linked": True})).json()
    g = next(c for c in cov["units"] if c["unit"]["id"] == graph)
    assert [x["match"] for x in g["topics"]] == ["manual"] and cov["units_matched"] == 2
    ds = by["Data structures"]["unit"]["id"]
    cov = (await u.post(f"/api/v1/goals/{goal['id']}/syllabus/links",
                        json={"unit_id": ds, "topic_id": t, "linked": False})).json()
    d = next(c for c in cov["units"] if c["unit"]["id"] == ds)
    assert t not in [x["topic_id"] for x in d["topics"]]

    # Private to its author; built-ins can't be deleted.
    other = make_user()
    assert (await other.get(f"/api/v1/syllabi/{syl['id']}")).status_code == 404
    gate = next(s for s in built if s["built_in"])
    assert (await u.delete(f"/api/v1/syllabi/{gate['id']}")).status_code == 404
    assert (await u.delete(f"/api/v1/goals/{goal['id']}/syllabus")).status_code == 204
    assert (await u.delete(f"/api/v1/syllabi/{syl['id']}")).status_code == 204


async def test_syllabus_is_sent_to_roadmap_generation(make_user, monkeypatch):
    from app.modules.roadmaps import service as roadmaps

    seen = {}
    real = roadmaps.generate_structured

    async def spy(prompt, *a, **kw):  # type: ignore[no-untyped-def]
        seen["prompt"] = prompt.user
        return await real(prompt, *a, **kw)

    monkeypatch.setattr(roadmaps, "generate_structured", spy)
    u = make_user()
    gate = next(s for s in (await u.get("/api/v1/syllabi")).json() if s["title"].startswith("GATE"))
    goal = (await u.post("/api/v1/goals", json={"title": "GATE prep"})).json()
    r = await u.put(f"/api/v1/goals/{goal['id']}/syllabus", json={"syllabus_id": gate["id"]})
    assert r.status_code == 200 and r.json()["has_roadmap"] is False
    assert (await u.get(f"/api/v1/goals/{goal['id']}")).json()["exam_target"] == "GATE CS"
    from tests.conftest import drain_jobs

    assert (await u.post("/api/v1/roadmaps/generate", json={"goal_id": goal["id"]})).status_code == 202
    await drain_jobs()
    assert "syllabus_outline" in seen["prompt"] and "Theory of Computation" in seen["prompt"]


# ------------------------------------------------------------------------------------------------ groups
async def test_study_group_roles_sharing_and_copy(make_user):
    owner, mentor, member, outsider = make_user(), make_user(), make_user(), make_user()
    await owner.patch("/api/v1/users/me", json={"display_name": "Asha"})
    r = await owner.post("/api/v1/groups", json={"name": "DSA circle"})
    assert r.status_code == 201, r.text
    g = r.json()
    assert g["role"] == "owner" and len(g["invite_code"]) == 8 and g["permissions"]["manage"]
    gid, code = g["id"], g["invite_code"]

    assert (await outsider.get(f"/api/v1/groups/{gid}")).status_code == 404
    assert (await member.post("/api/v1/groups/join", json={"code": "WRONGCOD"})).status_code == 404
    j = (await member.post("/api/v1/groups/join", json={"code": code.lower()})).json()
    assert j["role"] == "member" and j["invite_code"] is None and not j["permissions"]["moderate"]
    await mentor.post("/api/v1/groups/join", json={"code": code})
    assert (await member.patch(f"/api/v1/groups/{gid}/members/{mentor.id}", json={"role": "mentor"})).status_code == 403
    r = await owner.patch(f"/api/v1/groups/{gid}/members/{mentor.id}", json={"role": "mentor"})
    assert r.status_code == 200
    roles = {m["user_id"]: m["role"] for m in r.json()["members"]}
    assert roles[str(mentor.id)] == "mentor" and r.json()["member_count"] == 3
    assert all("email" not in m for m in r.json()["members"])

    # The owner shares a roadmap (with progress) and a playlist (no copies).
    goal, topic = await _topic(owner, "Data Structures")
    await owner.patch(f"/api/v1/topics/{topic['id']}/progress", json={"status": "completed"})
    pl = (await owner.post("/api/v1/playlists", json={"title": "DSA Week 1"})).json()
    await owner.post(f"/api/v1/playlists/{pl['id']}/items", json={"kind": "lesson", "topic_id": topic["id"]})
    await owner.post(f"/api/v1/playlists/{pl['id']}/items", json={"kind": "task", "title": "10 array problems"})
    assert (await member.post(f"/api/v1/groups/{gid}/shares",
                              json={"kind": "roadmap", "goal_id": goal["id"]})).status_code == 404  # not theirs
    rs = (await owner.post(f"/api/v1/groups/{gid}/shares", json={"kind": "roadmap", "goal_id": goal["id"],
                                                                  "note": "My plan"})).json()
    ps = (await owner.post(f"/api/v1/groups/{gid}/shares", json={"kind": "playlist", "playlist_id": pl["id"],
                                                                  "allow_copy": False, "show_progress": False})).json()
    assert rs["sharer_name"] == "Asha" and rs["progress_percent"] > 0 and ps["progress_percent"] is None

    view = (await member.get(f"/api/v1/group-shares/{rs['id']}")).json()
    topics = [t for m in view["roadmap"]["modules"] for t in m["topics"]]
    assert topics[0]["status"] == "completed" and view["roadmap"]["goal_title"] == "Data Structures"
    pview = (await member.get(f"/api/v1/group-shares/{ps['id']}")).json()
    assert [i["title"] for i in pview["playlist"]["items"]][1] == "10 array problems"
    assert all(i["done"] is None for i in pview["playlist"]["items"])
    assert (await outsider.get(f"/api/v1/group-shares/{rs['id']}")).status_code == 404

    # Copies: the playlist forbids it; the roadmap becomes the member's own goal with no progress.
    assert (await member.post(f"/api/v1/group-shares/{ps['id']}/copy")).status_code == 403
    r = await member.post(f"/api/v1/group-shares/{rs['id']}/copy")
    assert r.status_code == 201, r.text
    copy = r.json()
    mine = (await member.get(f"/api/v1/goals/{copy['goal_id']}/roadmap")).json()
    my_topics = [t for m in mine["modules"] for t in m["topics"]]
    assert mine["status"] == "active" and len(my_topics) == len(topics)
    assert all(t["status"] != "completed" for t in my_topics)
    assert my_topics[1]["prerequisites"] == [my_topics[0]["id"]]

    # Members can't remove others' shares; mentors can. Leaving unshares your things.
    assert (await member.delete(f"/api/v1/group-shares/{ps['id']}")).status_code == 403
    assert (await mentor.delete(f"/api/v1/group-shares/{ps['id']}")).status_code == 204
    mgoal, _ = await _topic(member, "Graphs")
    assert (await member.post(f"/api/v1/groups/{gid}/shares",
                              json={"kind": "roadmap", "goal_id": mgoal["id"]})).status_code == 201
    assert (await member.post(f"/api/v1/groups/{gid}/leave")).status_code == 204
    detail = (await owner.get(f"/api/v1/groups/{gid}")).json()
    assert detail["member_count"] == 2 and [s["title"] for s in detail["shares"]] == ["Data Structures"]
    assert (await member.get(f"/api/v1/groups/{gid}")).status_code == 404

    # Owner can't leave; transfers ownership instead. New invite code invalidates the old one.
    assert (await owner.post(f"/api/v1/groups/{gid}/leave")).status_code == 409
    r = await owner.patch(f"/api/v1/groups/{gid}/members/{mentor.id}", json={"role": "owner"})
    assert r.status_code == 200 and r.json()["role"] == "mentor"
    r = await mentor.patch(f"/api/v1/groups/{gid}", json={"new_invite_code": True})
    assert r.json()["invite_code"] != code
    assert (await outsider.post("/api/v1/groups/join", json={"code": code})).status_code == 404
    assert (await owner.delete(f"/api/v1/groups/{gid}")).status_code == 403
    assert (await mentor.delete(f"/api/v1/groups/{gid}")).status_code == 204


async def test_low_bandwidth_preference_roundtrip(make_user):
    u = make_user()
    prefs = (await u.get("/api/v1/users/me")).json()["preferences"]
    assert prefs["low_bandwidth"] is False
    r = await u.patch("/api/v1/users/me", json={"preferences": {**prefs, "low_bandwidth": True}})
    assert r.status_code == 200 and r.json()["preferences"]["low_bandwidth"] is True


async def test_tours_seen_preference_roundtrip(make_user):
    u = make_user()
    prefs = (await u.get("/api/v1/users/me")).json()["preferences"]
    assert prefs["tours_seen"] == []
    r = await u.patch("/api/v1/users/me", json={"preferences": {**prefs, "tours_seen": ["lesson"]}})
    assert r.status_code == 200 and r.json()["preferences"]["tours_seen"] == ["lesson"]
    r = await u.patch("/api/v1/users/me", json={"preferences": {**prefs, "tours_seen": ["elsewhere"]}})
    assert r.status_code == 422
