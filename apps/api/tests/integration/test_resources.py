"""Blueprint v1.1 resource subsystem against real Postgres: catalogue, recommendations, fallback, library,
playback progress, notes, feedback and moderation. YouTube is replaced by a fake adapter; no network calls."""

import uuid

import pytest
from pydantic import SecretStr

from app.core.config import get_settings
from app.modules.resources import providers
from tests.conftest import drain_jobs

pytestmark = pytest.mark.db


def _video(vid: str, title: str, *, channel: str = "UCchan", seconds: int = 600, embeddable: bool = True,
           lang: str | None = None) -> dict:
    sn = {"title": title, "channelTitle": f"Channel {channel}", "channelId": channel,
          "publishedAt": "2025-01-01T00:00:00Z", "description": f"{title} lecture"}
    if lang:
        sn["defaultAudioLanguage"] = lang
    return {"id": vid, "snippet": sn, "contentDetails": {"duration": f"PT{seconds // 60}M", "caption": "false"},
            "status": {"embeddable": embeddable, "privacyStatus": "public", "uploadStatus": "processed"}}


@pytest.fixture
def fake_youtube(monkeypatch):
    state = {"videos": [], "fail": None, "calls": 0}

    async def search(query, language, max_results=15, user_id=None):
        state["calls"] += 1
        if state["fail"]:
            raise providers.ProviderUnavailable(state["fail"])
        return [providers.YouTubeHit(i + 1, providers.normalise_video(v, get_settings().youtube_verified_channels))
                for i, v in enumerate(state["videos"])]

    monkeypatch.setattr(providers, "youtube_search", search)
    return state


async def _topic(u, subject: str):
    goal = (await u.post("/api/v1/goals", json={"title": subject, "daily_minutes": 30})).json()
    r = await u.post("/api/v1/roadmaps/generate", json={"goal_id": goal["id"]})
    assert r.status_code == 202, r.text
    await drain_jobs()
    rid = (await u.get(f"/api/v1/jobs/{r.json()['job_id']}")).json()["result"]["roadmap_id"]
    roadmap = (await u.post(f"/api/v1/roadmaps/{rid}/activate")).json()
    return goal, roadmap["modules"][0]["topics"][0]


async def _curate(mod, **kw):
    body = {"source_code": "nptel", "resource_type": "course", "access_type": "free", **kw}
    body.setdefault("external_id", uuid.uuid4().hex)
    body.setdefault("canonical_url", f"https://nptel.ac.in/courses/{body['external_id']}")
    r = await mod.post("/api/v1/admin/resources", json=body)
    assert r.status_code == 200, r.text
    return r.json()


async def test_sources_and_moderator_only_admin(make_user):
    u = make_user()
    r = await u.get("/api/v1/sources")
    assert r.status_code == 200
    codes = {s["code"] for s in r.json()["sources"]}
    assert {"nptel", "swayam", "ncert_epathshala", "khan_academy", "mit_ocw", "openstax", "freecodecamp",
            "youtube"} <= codes
    assert r.json()["live_providers"]["youtube"] is False  # no API key in tests
    assert r.json()["filters"]["durations"] == ["under_10", "10_30", "30_60", "full_course"]
    # Plain learners can't see or use the moderation surface (RES-09).
    assert (await u.get("/api/v1/admin/resource-feedback")).status_code == 404
    assert (await u.post("/api/v1/admin/resources", json={
        "source_code": "nptel", "external_id": "x", "resource_type": "course", "title": "x",
        "canonical_url": "https://nptel.ac.in/x"})).status_code == 404
    assert (await u.patch("/api/v1/admin/sources/nptel", json={"enabled": False})).status_code == 404


async def test_topic_recommendations_with_live_and_curated_sources(make_user, fake_youtube):
    u, mod = make_user(), make_user().as_moderator()
    goal, topic = await _topic(u, "Photosynthesis Biology")
    course = await _curate(mod, title="Photosynthesis Biology full course", level="beginner", language="en",
                           duration_seconds=5 * 3600)
    book = await _curate(mod, source_code="openstax", resource_type="textbook",
                         title="Photosynthesis Biology chapter 8",
                         canonical_url="https://openstax.org/books/biology-2e/pages/8-introduction")
    fake_youtube["videos"] = [_video("vidA1", "Photosynthesis Biology explained", seconds=1080, lang="hi"),
                              _video("vidA2", "Photosynthesis Biology light reactions", channel="UCother"),
                              _video("vidA3", "Photosynthesis Biology no embed", channel="UCthird", embeddable=False)]

    r = await u.get("/api/v1/resources/recommendations", params={"topic_id": topic["id"], "limit": 6})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["degraded"] is False and body["topic_id"] == topic["id"]
    results = {x["resource_id"]: x for x in body["results"]}
    assert course["resource_id"] in results and book["resource_id"] in results
    for x in body["results"]:  # RES-01 / RES-07: attribution, canonical link, usage metadata
        assert x["source"]["name"] and x["canonical_url"].startswith("https://") and x["usage"]["policy"]
        assert x["match_reason"] and set(x["score_components"]) == {
            "relevance", "source", "level", "language", "time", "freshness", "feedback"}
    vids = [x for x in body["results"] if x["type"] == "video"]
    assert {v["playback"] for v in vids} == {"official_embed", "open_on_provider"}
    no_embed = next(v for v in vids if v["title"].endswith("no embed"))
    assert no_embed["embed_url"] is None
    hindi = next(v for v in vids if v["title"].endswith("explained"))
    assert "Hindi lecture" in hindi["badges"] and "About 18 minutes" in hindi["badges"]
    assert results[book["resource_id"]]["usage"]["policy"] == "link_only"
    assert results[book["resource_id"]]["usage"]["licence"] == "CC BY-NC-SA 4.0"
    assert any("Official NPTEL" in b for b in results[course["resource_id"]]["badges"])
    assert {a["action"] for a in body["next_actions"]} >= {"quiz", "lesson", "flashcards"}  # RES-10

    # Filters only match known metadata (RES-02).
    r = await u.get("/api/v1/resources/recommendations",
                    params={"topic_id": topic["id"], "type": "video", "language": "hi"})
    assert [x["title"] for x in r.json()["results"]] == ["Photosynthesis Biology explained"]
    r = await u.get("/api/v1/resources/recommendations",
                    params={"topic_id": topic["id"], "duration": "full_course"})
    assert [x["resource_id"] for x in r.json()["results"]] == [course["resource_id"]]

    # Another learner can't ask for recommendations on this learner's topic.
    other = make_user()
    r = await other.get("/api/v1/resources/recommendations", params={"topic_id": topic["id"]})
    assert r.status_code == 404


async def test_provider_outage_falls_back_to_cached_catalogue(make_user, fake_youtube):
    u = make_user()
    _, topic = await _topic(u, "Thermodynamics Physics")
    fake_youtube["videos"] = [_video("vidT1", "Thermodynamics Physics first law")]
    first = (await u.get("/api/v1/resources/recommendations", params={"topic_id": topic["id"]})).json()
    assert first["degraded"] is False and first["results"]

    fake_youtube["fail"] = "quota_exhausted"
    r = await u.get("/api/v1/resources/recommendations", params={"topic_id": topic["id"]})
    body = r.json()
    assert r.status_code == 200 and body["degraded"] is True and body["degraded_reason"] == "quota_exhausted"
    assert [x["title"] for x in body["results"]] == ["Thermodynamics Physics first law"]  # RES-08
    assert body["last_refreshed_at"] is not None


async def test_search_library_and_cross_user_isolation(make_user, fake_youtube):
    u, other, mod = make_user(), make_user(), make_user().as_moderator()
    res = await _curate(mod, title="Organic Chemistry reactions course", source_code="swayam",
                        canonical_url="https://swayam.gov.in/nd1_noc_orgchem")
    r = await u.get("/api/v1/resources/search", params={"q": "organic chemistry"})
    assert r.status_code == 200
    assert res["resource_id"] in [x["resource_id"] for x in r.json()["results"]]

    rid = res["resource_id"]
    r = await u.post(f"/api/v1/resources/{rid}/save", json={"collection_name": "Week 1"})
    assert r.status_code == 200 and r.json() == {"resource_id": rid, "saved": True, "collections": ["Week 1"]}
    await u.post(f"/api/v1/resources/{rid}/save", json={})
    lib = (await u.get("/api/v1/resources/library")).json()
    assert lib["collections"] == ["Saved", "Week 1"] and len(lib["items"]) == 2  # RES-04
    assert (await u.get("/api/v1/resources/library", params={"collection": "Week 1"})).json()["items"][0][
        "resource"]["resource_id"] == rid
    detail = (await u.get(f"/api/v1/resources/{rid}")).json()
    assert {s["collection_name"] for s in detail["saves"]} == {"Saved", "Week 1"}

    # Other learners see the shared catalogue entry but none of this learner's activity.
    assert (await other.get("/api/v1/resources/library")).json()["items"] == []
    assert (await other.get(f"/api/v1/resources/{rid}")).json()["saves"] == []
    r = await u.post(f"/api/v1/resources/{rid}/save", json={"saved": False, "collection_name": "Week 1"})
    assert r.json()["collections"] == ["Saved"]

    # Smuggled user ids are rejected.
    r = await u.post(f"/api/v1/resources/{rid}/save", json={"user_id": str(other.id)})
    assert r.status_code == 422
    assert (await u.get(f"/api/v1/resources/{uuid.uuid4()}")).status_code == 404


async def test_progress_is_bounded_and_never_touches_mastery(make_user, fake_youtube):
    u = make_user()
    goal, topic = await _topic(u, "Linear Algebra Maths")
    fake_youtube["videos"] = [_video("vidL1", "Linear Algebra Maths vectors", seconds=600)]
    rec = (await u.get("/api/v1/resources/recommendations", params={"topic_id": topic["id"],
                                                                    "type": "video"})).json()
    vid = rec["results"][0]["resource_id"]
    mastery_before = (await u.get(f"/api/v1/goals/{goal['id']}/mastery")).json()

    r = await u.post(f"/api/v1/resources/{vid}/progress", json={
        "event": "open", "topic_id": topic["id"], "recommendation_request_id": rec["request_id"]})
    assert r.status_code == 200 and r.json()["credited_seconds"] == 0
    # A client claiming 9 minutes watched a moment after opening gets credited only wall-clock time.
    r = await u.post(f"/api/v1/resources/{vid}/progress", json={"event": "heartbeat", "position_seconds": 540})
    assert r.status_code == 200 and r.json()["credited_seconds"] <= 10
    assert r.json()["progress"]["completed_at"] is None
    r = await u.post(f"/api/v1/resources/{vid}/progress", json={"event": "ended", "position_seconds": 600,
                                                                "topic_id": topic["id"]})
    body = r.json()
    assert body["progress"]["completed_at"] is None  # not enough real viewing to count as watched
    assert {a["action"] for a in body["next_actions"]} >= {"quiz", "note"}
    assert (await u.post(f"/api/v1/resources/{vid}/progress",
                         json={"event": "heartbeat", "position_seconds": 5000})).status_code == 422
    assert (await u.post(f"/api/v1/resources/{vid}/progress",
                         json={"event": "heartbeat", "completed": True})).status_code == 422  # no client flags

    # RES-05: engagement is stored apart from mastery; watching changes neither mastery nor topic status.
    assert (await u.get(f"/api/v1/goals/{goal['id']}/mastery")).json() == mastery_before
    t = (await u.get(f"/api/v1/topics/{topic['id']}")).json()
    assert t["status"] == topic["status"]


async def test_link_only_resources_only_record_opens(make_user):
    u, mod = make_user(), make_user().as_moderator()
    res = await _curate(mod, title="Kinematics chapter", source_code="ncert_epathshala", resource_type="textbook",
                        canonical_url="https://epathshala.nic.in/kinematics")
    rid = res["resource_id"]
    assert res["playback"] == "open_on_provider" and res["usage"]["note"].startswith("Link only")
    assert (await u.post(f"/api/v1/resources/{rid}/progress", json={"event": "open"})).status_code == 200
    r = await u.post(f"/api/v1/resources/{rid}/progress", json={"event": "heartbeat", "position_seconds": 10})
    assert r.status_code == 422


async def test_timestamp_notes(make_user, fake_youtube):
    u, other = make_user(), make_user()
    _, topic = await _topic(u, "Electrochemistry Notes")
    fake_youtube["videos"] = [_video("vidE1", "Electrochemistry Notes cells", seconds=1200)]
    rec = (await u.get("/api/v1/resources/recommendations", params={"topic_id": topic["id"],
                                                                    "type": "video"})).json()
    vid = rec["results"][0]["resource_id"]
    r = await u.post(f"/api/v1/resources/{vid}/notes", json={"body": "Anode is oxidation", "position_seconds": 95,
                                                             "topic_id": topic["id"]})
    assert r.status_code == 201, r.text
    note = r.json()
    assert note["open_url"].endswith("watch?v=vidE1&t=95s")
    assert (await u.post(f"/api/v1/resources/{vid}/notes",
                         json={"body": "x", "position_seconds": 5000})).status_code == 422
    assert [n["body"] for n in (await u.get(f"/api/v1/resources/{vid}/notes")).json()] == ["Anode is oxidation"]
    assert (await other.get(f"/api/v1/resources/{vid}/notes")).json() == []
    assert (await other.patch(f"/api/v1/resource-notes/{note['id']}", json={"body": "pwned"})).status_code == 404
    assert (await other.delete(f"/api/v1/resource-notes/{note['id']}")).status_code == 404
    # A note can't be tied to someone else's topic.
    r = await other.post(f"/api/v1/resources/{vid}/notes", json={"body": "x", "topic_id": topic["id"]})
    assert r.status_code == 404
    r = await u.patch(f"/api/v1/resource-notes/{note['id']}", json={"body": "Anode: oxidation"})
    assert r.json()["body"] == "Anode: oxidation"
    assert (await u.delete(f"/api/v1/resource-notes/{note['id']}")).status_code == 204


async def test_reports_hide_item_until_moderator_review(make_user):
    mod = make_user().as_moderator()
    res = await _curate(mod, title="Quantum Mechanics lecture series", source_code="mit_ocw",
                        canonical_url="https://ocw.mit.edu/courses/qm")
    rid = res["resource_id"]
    learners = [make_user() for _ in range(3)]
    r = await learners[0].post(f"/api/v1/resources/{rid}/feedback", json={"feedback_type": "broken",
                                                                          "reason": "404 page"})
    assert r.status_code == 201
    again = await learners[0].post(f"/api/v1/resources/{rid}/feedback", json={"feedback_type": "broken"})
    assert again.status_code == 200 and again.json()["id"] == r.json()["id"]  # no stacking
    assert (await learners[1].get(f"/api/v1/resources/{rid}")).status_code == 200
    await learners[1].post(f"/api/v1/resources/{rid}/feedback", json={"feedback_type": "unsuitable"})
    await learners[2].post(f"/api/v1/resources/{rid}/feedback", json={"feedback_type": "misleading"})
    assert (await learners[1].get(f"/api/v1/resources/{rid}")).status_code == 404  # suppressed pending review

    queue = (await mod.get("/api/v1/admin/resource-feedback")).json()  # RES-06
    item = next(q for q in queue if q["resource"]["resource_id"] == rid)
    assert item["reporters"] == 3 and item["by_type"] == {"broken": 1, "unsuitable": 1, "misleading": 1}
    assert item["reasons"] == ["404 page"] and "user_id" not in str(item)
    r = await mod.post(f"/api/v1/admin/resources/{rid}/moderation", json={"decision": "restore"})
    assert r.status_code == 200 and r.json()["availability_status"] == "available"
    assert (await learners[1].get(f"/api/v1/resources/{rid}")).status_code == 200
    assert all(q["resource"]["resource_id"] != rid for q in (await mod.get("/api/v1/admin/resource-feedback")).json())


async def test_disabling_a_source_hides_its_resources(make_user):
    u, mod = make_user(), make_user().as_moderator()
    res = await _curate(mod, title="Khan practice set fractions", source_code="khan_academy",
                        resource_type="practice", canonical_url="https://www.khanacademy.org/fractions")
    assert (await u.get(f"/api/v1/resources/{res['resource_id']}")).status_code == 200
    assert (await mod.patch("/api/v1/admin/sources/khan_academy", json={"enabled": False})).status_code == 200
    try:
        assert (await u.get(f"/api/v1/resources/{res['resource_id']}")).status_code == 404
        assert "khan_academy" not in {s["code"] for s in (await u.get("/api/v1/sources")).json()["sources"]}
    finally:
        await mod.patch("/api/v1/admin/sources/khan_academy", json={"enabled": True})


async def test_background_refresh_marks_removed_videos(make_user, fake_youtube, monkeypatch):
    from app.core.database import service_session
    from app.modules.resources.service import refresh_catalogue

    u = make_user()
    _, topic = await _topic(u, "Plate Tectonics Geography")
    fake_youtube["videos"] = [_video("vidP1", "Plate Tectonics Geography basics"),
                              _video("vidP2", "Plate Tectonics Geography faults", channel="UCx")]
    rec = (await u.get("/api/v1/resources/recommendations", params={"topic_id": topic["id"],
                                                                    "type": "video"})).json()
    gone = next(x["resource_id"] for x in rec["results"] if x["title"].endswith("faults"))

    async def videos(ids):
        return [_video("vidP1", "Plate Tectonics Geography basics")] if "vidP1" in ids else []

    monkeypatch.setattr(providers, "youtube_videos", videos)
    monkeypatch.setattr(get_settings(), "youtube_api_key", SecretStr("test-key"))
    monkeypatch.setattr(get_settings(), "resource_recheck_days", -1)  # treat everything as stale
    async with service_session() as s:
        stats = await refresh_catalogue(s, batch=500)
    assert stats["checked"] >= 2
    assert (await u.get(f"/api/v1/resources/{gone}")).json()["availability_status"] == "unavailable"
    fake_youtube["videos"] = fake_youtube["videos"][:1]  # a live search no longer returns the removed video
    rec = (await u.get("/api/v1/resources/recommendations", params={"topic_id": topic["id"], "type": "video"}))
    assert gone not in [x["resource_id"] for x in rec.json()["results"]]


async def test_verified_channel_videos_get_official_badge_and_trust(make_user, fake_youtube):
    u = make_user()
    _, topic = await _topic(u, "Fluid Mechanics Engineering")
    fake_youtube["videos"] = [
        _video("vidF1", "Fluid Mechanics Engineering basics", channel="UCrandomcreator0000000000"),
        _video("vidF2", "Fluid Mechanics Engineering basics", channel="UC640y4UvDAlya_WOj5U4pfA"),
    ]
    body = (await u.get("/api/v1/resources/recommendations",
                        params={"topic_id": topic["id"], "type": "video"})).json()
    first, second = body["results"]
    assert first["canonical_url"].endswith("vidF2")  # the NPTEL upload outranks an identical community video
    assert "Official NPTEL video" in first["badges"] and first["score_components"]["source"] == 1.0
    assert not any(b.startswith("Official") for b in second["badges"])
    assert second["score_components"]["source"] == 0.4
