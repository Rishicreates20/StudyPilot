from datetime import UTC, datetime
from zoneinfo import ZoneInfo

import pytest

from app.modules.tutor.recall import parse_range
from app.modules.tutor.service import SourceMarkers
from app.services.web_search import WebResult

IST = ZoneInfo("Asia/Kolkata")
NOW = datetime(2026, 12, 30, 20, 0, tzinfo=UTC)  # Thursday 31 December, 01:30 in India


@pytest.mark.parametrize(("text", "first", "last"), [
    ("What did I ask yesterday?", "2026-12-30", "2026-12-30"),  # the learner's day, not UTC's
    ("what did we discuss on Monday", "2026-12-28", "2026-12-28"),
    ("What did I ask last Thursday?", "2026-12-24", "2026-12-24"),
    ("What did I ask this Thursday?", "2026-12-31", "2026-12-31"),  # today is one
    ("What did I ask on 29 February?", "2024-02-29", "2024-02-29"),
    ("which doubts did I ask on 3 November?", "2026-11-03", "2026-11-03"),
    ("What did I ask on December 31st 2025", "2025-12-31", "2025-12-31"),
    ("what did you explain two days ago", "2026-12-29", "2026-12-29"),
    ("my questions from last month", "2026-11-01", "2026-11-30"),
    ("Show yesterday's questions", "2026-12-30", "2026-12-30"),
    ("List doubts from last week", "2026-12-21", "2026-12-27"),
    ("What did I ask on 9999-12-30?", "9999-12-30", "9999-12-30"),
])
def test_dates_resolve_in_the_learners_time_zone(text, first, last):
    r = parse_range(text, NOW, IST)
    assert r.start.astimezone(IST).isoformat()[:19] == f"{first}T00:00:00"
    assert (r.end.astimezone(IST).date() - r.start.astimezone(IST).date()).days >= 1
    assert r.end.astimezone(IST).isoformat()[:10] == datetime.fromordinal(
        datetime.fromisoformat(last).toordinal() + 1).isoformat()[:10]


def test_minutes_ago_is_a_window():
    r = parse_range("what did I ask 10 minutes ago", NOW, IST)
    assert (NOW - r.start).seconds == 900 and (NOW - r.end).seconds == 300


@pytest.mark.parametrize("text", ["What happened on 3 November 1918?", "Explain photosynthesis", "why?",
                                  "what did I ask on 31 February", "Practice questions on the French Revolution",
                                  "What did I ask on 9999-12-31?", "What did I ask on 0001-01-01?"])
def test_other_questions_are_not_recall(text):
    assert parse_range(text, NOW, IST) is None


def run(pieces, count=2):
    m = SourceMarkers(count)
    return "".join([*(m.feed(p) for p in pieces), m.flush()]), m.used


def test_markers_are_removed_even_in_pieces():
    assert run(["Light is absorbed [", "S", "1", "]. Sugar is made [S2, S1]."]) == (
        "Light is absorbed. Sugar is made.", [1, 2])


def test_invented_sources_are_dropped_and_other_brackets_kept():
    assert run(["True [S9]. Use a[", "0] and [", "Slope] and x["]) == ("True. Use a[0] and [Slope] and x[", [])


def test_web_markers_are_numbered_and_unknown_links_dropped_in_pieces():
    web = [WebResult(f"w{i}", "t", f"https://site{i}.example/a", "c") for i in (1, 2)]
    m = SourceMarkers(1, web)
    pieces = ["Dates changed [w", "2]. See ht", "tps://fake.exa", "mple/x, or https://site1.example/a",
              " [S1, w1, w9]. Oh"]
    assert "".join([*(m.feed(p) for p in pieces), m.flush()]) == (
        "Dates changed [1]. See , or https://site1.example/a [2]. Oh")
    assert m.used == [1] and [w.ref for w in m.web_used] == ["w2", "w1"]
