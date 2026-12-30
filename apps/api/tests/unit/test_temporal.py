from datetime import UTC, datetime, timedelta

import pytest

from app.services.temporal import ago, detect_recall, parse_range, stamp, zone

NOW = datetime(2026, 11, 11, 15, 36, 2, tzinfo=UTC)  # a Wednesday; 21:06 in India
IST = zone("Asia/Kolkata")
UTC_ZONE = zone("UTC")


@pytest.mark.parametrize(("text", "start", "end"), [
    ("what did I ask yesterday?", "2026-11-10T00:00", "2026-11-11T00:00"),
    ("what did I ask on 3 November? Is it still right today?", "2026-11-03T00:00", "2026-11-04T00:00"),
    ("what did I ask on November 3rd", "2026-11-03T00:00", "2026-11-04T00:00"),
    ("what did I ask on 25 December", "2025-12-25T00:00", "2025-12-26T00:00"),
    ("what did I ask on 2026-11-02", "2026-11-02T00:00", "2026-11-03T00:00"),
    ("On Monday I asked about limits", "2026-11-09T00:00", "2026-11-10T00:00"),
    ("last Wednesday I asked about limits", "2026-11-04T00:00", "2026-11-05T00:00"),
    ("what did I ask 2 days ago", "2026-11-09T00:00", "2026-11-10T00:00"),
    ("what did I ask last week", "2026-11-02T00:00", "2026-11-09T00:00"),
    ("what did I ask last month", "2026-10-01T00:00", "2026-11-01T00:00"),
    ("what did I ask 10 minutes ago", "2026-11-11T15:21:02", "2026-11-11T15:31:02"),
    ("what have I asked since Monday", "2026-11-09T00:00", "2026-11-11T15:36:02"),
    ("what did I ask today", "2026-11-11T00:00", "2026-11-11T15:36:02"),
])
def test_ranges(text, start, end):
    r = parse_range(text, NOW, UTC_ZONE)
    assert r and (r.start.replace(tzinfo=None), r.end.replace(tzinfo=None)) == (
        datetime.fromisoformat(start), datetime.fromisoformat(end))


def test_days_follow_the_learners_time_zone():
    r = parse_range("what did I ask yesterday", NOW, IST)
    assert r and r.start == datetime(2026, 11, 9, 18, 30, tzinfo=UTC) and r.end - r.start == timedelta(days=1)


def test_impossible_dates_are_not_a_range():
    assert parse_range("what did I ask on 31 February", NOW, UTC_ZONE) is None
    assert parse_range("what did I ask on 2026-13-45", NOW, UTC_ZONE) is None


@pytest.mark.parametrize("text", [
    "What is the derivative of x^2?", "What happened in the 1857 revolt?", "Explain yesterday's lesson on limits",
    "What is the last step of glycolysis?", "Which ruler came before Ashoka?",
])
def test_ordinary_questions_are_not_recall(text):
    assert detect_recall(text, NOW, IST) is None


def test_recall_keeps_only_the_subject_words():
    r = detect_recall("When did I ask about photosynthesis?", NOW, IST)
    assert r and r.range is None and r.words == ["photosynthesis"]
    r = detect_recall("What did I ask you earlier?", NOW, IST)
    assert r and r.range is None and r.words == []
    r = detect_recall("Last Tuesday I asked you about limits. Is your answer still correct?", NOW, IST)
    assert r and r.range and r.range.label == "Tuesday 10 November 2026" and r.words == ["limits"]


def test_unknown_zones_fall_back():
    assert zone("Not/AZone", "Asia/Kolkata").key == "Asia/Kolkata"
    assert zone("../../etc/passwd").key == "UTC"


def test_times_are_written_out():
    assert stamp(NOW, IST) == "Wed 11 November 2026, 21:06"
    assert [ago(timedelta(**d)) for d in ({"seconds": 5}, {"minutes": 1}, {"hours": 5}, {"days": 2})] == [
        "just now", "1 minute ago", "5 hours ago", "2 days ago"]
