"""Dates in a learner's message ("what did I ask on Monday?"), resolved to exact bounds in code so the model never does
date arithmetic. Ported from Chronos (github.com/Rishicreates20/chronos-search-agent, src/temporal.ts)."""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
_MONTH = (r"(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|"
          r"oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)")
_NUMBERS = {"a": 1, "an": 1, "one": 1, "two": 2, "a couple of": 2, "three": 3, "a few": 3, "four": 4, "five": 5,
            "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10}
_AGO = re.compile(r"\b(\d{1,3}|a couple of|a few|an?|one|two|three|four|five|six|seven|eight|nine|ten)\s+"
                  r"(minute|min|hour|hr|day|week|month)s?\s+(?:ago|back)\b")
_ISO = re.compile(r"\b(\d{4})-(\d{2})-(\d{2})\b")
_DAY_MONTH = re.compile(rf"\b(\d{{1,2}})(?:st|nd|rd|th)?\s+(?:of\s+)?{_MONTH}\b(?:,?\s+(\d{{4}}))?")
_MONTH_DAY = re.compile(rf"\b{_MONTH}\s+(\d{{1,2}})(?:st|nd|rd|th)?\b(?:,?\s+(\d{{4}}))?")
_WEEKDAY = re.compile(rf"\b(on|last|this|since)\s+({'|'.join(WEEKDAYS)})\b")
# Only a message about the conversation itself is a recall: "what happened on 3 November 1918?" is a history question.
_ABOUT_US = re.compile(
    r"\b(i|we|you|my|our|your)\b.*\b(ask(ed)?|said|say|told|tell|discuss(ed)?|talk(ed)?|explain(ed)?|question(s)?|"
    r"doubt(s)?|chat|conversation|stud(y|ied)|learn(ed|t)?|cover(ed)?|stuck)\b", re.S)
# The same without a pronoun: "show yesterday's questions", "doubts from last week".
_WHEN = r"(?:yesterday|today|last night|(?:last|this) (?:week|month)|this morning)"
_OURS = r"(?:questions?|doubts?|chats?|conversations?)"
_DATED = re.compile(rf"\b{_WHEN}(?:['’]?s)?\s+{_OURS}\b|\b{_OURS}\s+(?:from\s+|of\s+)?{_WHEN}\b")


@dataclass(frozen=True, slots=True)
class DateRange:
    start: datetime  # inclusive, UTC
    end: datetime  # exclusive, UTC
    label: str


def stamp(at: datetime, tz: ZoneInfo) -> str:
    return at.astimezone(tz).strftime("%a %d %b %Y, %H:%M")


def parse_range(text: str, now: datetime, tz: ZoneInfo) -> DateRange | None:
    q = text.lower()
    if not (_ABOUT_US.search(q) or _DATED.search(q)):
        return None
    local = now.astimezone(tz)
    today = local.date()

    def days(first: date, last: date, label: str) -> DateRange | None:
        try:
            end = datetime.combine(last + timedelta(days=1), time.min, tzinfo=tz).astimezone(UTC)
            return DateRange(datetime.combine(first, time.min, tzinfo=tz).astimezone(UTC), end, label)
        except OverflowError:  # 31 December 9999, or 1 January 0001 in India: outside what a datetime can hold
            return None

    if m := _AGO.search(q):
        n = int(m[1]) if m[1].isdigit() else _NUMBERS[m[1]]
        if m[2] in ("minute", "min", "hour", "hr"):
            # "5 minutes ago" is approximate speech, so take a window around it.
            gone = timedelta(minutes=n) if m[2].startswith("min") else timedelta(hours=n)
            slack = max(gone / 2, timedelta(seconds=90))
            return DateRange(now - gone - slack, now - gone + slack, f"around {m[0]}")
        size, slack_days = {"day": (1, 0), "week": (7, 2), "month": (30, 5)}[m[2]]
        centre = today - timedelta(days=n * size)
        return days(centre - timedelta(days=slack_days), centre + timedelta(days=slack_days), m[0])
    if named := _named_date(q, today):
        return days(named, named, f"{named.day} {named:%B %Y}")
    if m := _WEEKDAY.search(q):
        back = (today.weekday() - WEEKDAYS.index(m[2])) % 7
        if not back and m[1] != "this":  # said on a Monday, "on Monday" means the last one
            back = 7
        day = today - timedelta(days=back)
        return days(day, today if m[1] == "since" else day, f"{m[0]} ({day.isoformat()})")
    monday = today - timedelta(days=today.weekday())
    first = today.replace(day=1)
    for phrase, start, end in (
        ("day before yesterday", today - timedelta(days=2), today - timedelta(days=2)),
        ("yesterday", today - timedelta(days=1), today - timedelta(days=1)),
        ("last night", today - timedelta(days=1), today),
        ("last week", monday - timedelta(days=7), monday - timedelta(days=1)),
        ("this week", monday, today),
        ("last month", (first - timedelta(days=1)).replace(day=1), first - timedelta(days=1)),
        ("this month", first, today),
        ("this morning", today, today),
        ("today", today, today),
    ):
        if phrase in q:
            return days(start, end, phrase)
    return None


def _named_date(q: str, today: date) -> date | None:
    try:
        if m := _ISO.search(q):
            return date(int(m[1]), int(m[2]), int(m[3]))
        if m := _DAY_MONTH.search(q):
            day, month, year = m[1], m[2], m[3]
        elif m := _MONTH_DAY.search(q):
            day, month, year = m[2], m[1], m[3]
        else:
            return None
        number = MONTHS.index(month[:3]) + 1
        if year:
            return date(int(year), number, int(day))
    except ValueError:  # 31 February 2026
        return None
    # With no year, the latest such date that isn't in the future. 29 February can be up to eight years back.
    for y in range(today.year, today.year - 9, -1):
        try:
            found = date(y, number, int(day))
        except ValueError:
            continue
        if found <= today:
            return found
    return None
