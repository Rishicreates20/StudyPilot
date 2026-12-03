import uuid
from datetime import UTC, datetime, timedelta

from app.modules.resources import ranking
from app.modules.resources.providers import normalise_video, parse_iso_duration
from app.modules.resources.service import credit_watch_time

NOW = datetime(2026, 12, 2, tzinfo=UTC)


def cand(title, **kw):
    base = dict(id=uuid.uuid4(), resource_type="video", title=title, description=None, creator_name="Chan",
                creator_key=None, duration_seconds=900, language=None, captions_available=None, level=None,
                access_type="free", availability_status="available", last_checked_at=NOW, published_at=None,
                source_code="youtube", source_name="YouTube", source_category="community", trust_tier=3)
    base.update(kw)
    return ranking.Candidate(**base)


CTX = ranking.Context(topic_title="Binary Search Trees", topic_text="Binary Search Trees insert delete traversal",
                      level="beginner", language="en", minutes_available=30, now=NOW)


def test_relevant_titles_outrank_unrelated_and_off_topic_is_dropped():
    good = cand("Binary search trees explained", creator_key="a")
    meh = cand("Trees in data structures", creator_key="b")
    off = cand("Cooking pasta at home", creator_key="c")
    out = ranking.rank([off, meh, good], CTX, ranking.Filters(), 5)
    titles = [s.candidate.title for s in out]
    assert titles[0] == good.title and off.title not in titles


def test_official_source_beats_equal_community_video():
    a = cand("Binary Search Trees", creator_key="a")
    b = cand("Binary Search Trees", creator_key="b", source_code="nptel", source_name="NPTEL",
             source_category="official", trust_tier=1)
    out = ranking.rank([a, b], CTX, ranking.Filters(), 5)
    assert out[0].candidate.id == b.id
    assert "Official NPTEL video" in out[0].badges


def test_filters_never_match_unknown_metadata():
    unknown = cand("Binary Search Trees", duration_seconds=None, language=None, level=None)
    assert not ranking.passes_filters(unknown, ranking.Filters(duration="10_30"))
    assert not ranking.passes_filters(unknown, ranking.Filters(languages=frozenset({"hi"})))
    assert not ranking.passes_filters(unknown, ranking.Filters(levels=frozenset({"beginner"})))
    assert ranking.passes_filters(cand("x", duration_seconds=700), ranking.Filters(duration="10_30"))
    assert ranking.passes_filters(cand("x", language="hi-IN"), ranking.Filters(languages=frozenset({"hi"})))
    assert ranking.passes_filters(cand("x", language="ta"), ranking.Filters(languages=frozenset({"other"})))
    for status in ("unavailable", "suppressed", "blocked"):
        assert not ranking.passes_filters(cand("x", availability_status=status), ranking.Filters())


def test_badges_only_from_known_metadata():
    _, badges = ranking.explain(cand("BST"), ranking.components(cand("BST"), CTX), CTX)
    assert not any(b.endswith("lecture") for b in badges) and "Beginner friendly" not in badges
    assert "Captions available" not in badges
    full = cand("BST", language="hi", level="beginner", captions_available=True, duration_seconds=1080)
    _, badges = ranking.explain(full, ranking.components(full, CTX), CTX)
    assert {"Hindi lecture", "Beginner friendly", "Captions available", "About 18 minutes"} <= set(badges)
    verified = cand("BST", verified_official="NPTEL")
    _, badges = ranking.explain(verified, ranking.components(verified, CTX), CTX)
    assert badges[0] == "Official NPTEL video"


def test_diversity_caps_creator_and_adds_a_non_video():
    same = [cand(f"Binary Search Trees part {i}", creator_key="one") for i in range(5)]
    book = cand("Binary Search Trees chapter", resource_type="textbook", duration_seconds=None, source_code="openstax",
                source_name="OpenStax", source_category="official", trust_tier=1, creator_key="os")
    out = ranking.rank([*same, book], CTX, ranking.Filters(), 3)
    keys = [s.candidate.creator_key for s in out]
    assert keys.count("one") == 2 and "os" in keys


def test_score_weights_sum_to_one_and_components_are_logged():
    assert abs(sum(ranking.WEIGHTS.values()) - 1.0) < 1e-9
    parts = ranking.components(cand("Binary Search Trees"), CTX)
    assert set(parts) == set(ranking.WEIGHTS) and 0 <= ranking.total(parts) <= 1


def test_time_fit_and_freshness():
    long = cand("BST", duration_seconds=4 * 3600)
    short = cand("BST", duration_seconds=600)
    assert ranking.time_fit(short, CTX) > ranking.time_fit(long, CTX)
    stale = cand("BST", last_checked_at=NOW - timedelta(days=90), availability_status="unknown")
    assert ranking.freshness(stale, CTX) < ranking.freshness(cand("BST"), CTX)
    old = cand("BST", published_at=NOW - timedelta(days=3650))
    assert ranking.freshness(old, CTX) == ranking.freshness(cand("BST"), CTX)  # fundamentals not penalised


def test_watch_credit_is_bounded_by_wall_clock():
    t0 = NOW
    assert credit_watch_time(0, t0, 60, t0 + timedelta(seconds=60)) == 60
    assert credit_watch_time(0, t0, 3000, t0 + timedelta(seconds=10)) == 25  # 10s * 2x + 5s slack
    assert credit_watch_time(500, t0, 100, t0 + timedelta(seconds=60)) == 0  # seeking back earns nothing


def test_parse_iso_duration():
    assert parse_iso_duration("PT18M") == 1080
    assert parse_iso_duration("PT1H2M3S") == 3723
    assert parse_iso_duration("P1DT1S") == 86401
    assert parse_iso_duration("bogus") is None and parse_iso_duration(None) is None


def test_normalise_video_never_invents_metadata():
    item = {"id": "abc123", "snippet": {"title": "BST", "channelTitle": "Chan", "channelId": "UC1",
                                        "publishedAt": "2024-01-02T03:04:05Z"},
            "contentDetails": {"duration": "PT10M", "caption": "false"},
            "status": {"embeddable": True, "privacyStatus": "public", "uploadStatus": "processed"}}
    row = normalise_video(item, {})
    assert row["language"] is None and row["captions_available"] is None and row["level"] is None
    assert row["embed_url"] == "https://www.youtube.com/embed/abc123" and row["duration_seconds"] == 600
    assert row["availability_status"] == "available" and row["creator_verified"] is False
    item["status"] = {"embeddable": False, "privacyStatus": "private"}
    item["snippet"]["defaultAudioLanguage"] = "hi"
    item["contentDetails"]["caption"] = "true"
    row = normalise_video(item, {"UC1": "nptel"})
    assert row["embed_url"] is None and row["usage_policy"] == "link_only"
    assert row["availability_status"] == "unavailable" and row["language"] == "hi"
    assert row["captions_available"] is True and row["creator_verified"] is True
    assert row["metadata_json"]["verified_source"] == "nptel"


def test_default_verified_channels_map_to_seeded_sources():
    import re
    from pathlib import Path

    from app.core.config import DEFAULT_VERIFIED_CHANNELS

    seed = (Path(__file__).resolve().parents[2] / "migrations" / "sql" / "0002_resources.sql").read_text()
    seeded = set(re.findall(r"^\s*\('([a-z0-9_]+)', '", seed, re.M))
    assert len(DEFAULT_VERIFIED_CHANNELS) == 5
    assert set(DEFAULT_VERIFIED_CHANNELS.values()) <= seeded
    assert all(re.fullmatch(r"UC[A-Za-z0-9_-]{22}", cid) for cid in DEFAULT_VERIFIED_CHANNELS)
