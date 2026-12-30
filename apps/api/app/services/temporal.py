"""Time in a learner's questions, resolved in code: "what did I ask last Tuesday?" becomes exact UTC bounds in their
time zone before any model runs, so the model never does date arithmetic. No model calls and no I/O here."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

DAY = timedelta(days=1)
_WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
_MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october",
           "november", "december"]

# The learner is asking about their own earlier questions. A false positive only adds a few lines of context.
_ASKED = r"(?:ask|asked|say|said|tell|told|mention|mentioned|discuss|discussed|talk|talked)"
_RECALL = re.compile(
    rf"\b(?:did|have|had) (?:i|we|you) (?:already |ever )?{_ASKED}\b|\b(?:i|we) (?:already |just )?"
    r"(?:asked|said|told|mentioned|discussed|talked)\b|\byou (?:said|told|mentioned|answered|explained|recommended)\b|"
    r"\byour (?:last |previous |earlier )?(?:answer|response|reply|explanation)\b|"
    r"\bmy (?:first|last|previous|earlier|past|recent|old) (?:question|doubt)s?\b|"
    r"\b(?:today|yesterday|this week|last week)(?:'s|’s) (?:question|doubt)s?\b|"
    r"\b(?:question|doubt)s? (?:i|we)(?:'ve| have)? asked\b", re.I)

_UNITS = {"second": 1, "sec": 1, "minute": 60, "min": 60, "hour": 3600, "hr": 3600, "day": 86400, "week": 604800,
          "month": 2592000}
_UNIT = r"(second|sec|minute|min|hour|hr|day|week|month)s?"
_NUMBERS = {"a": 1, "an": 1, "one": 1, "a couple of": 2, "two": 2, "a few": 3, "three": 3, "four": 4, "five": 5,
            "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10, "fifteen": 15, "twenty": 20, "thirty": 30,
            "half an": 0.5}
_NUM = r"(\d{1,4}|" + "|".join(sorted(_NUMBERS, key=len, reverse=True)) + ")"
_AGO = re.compile(rf"\b{_NUM}\s+{_UNIT}\s+(?:ago|back)\b")
_LAST_N = re.compile(rf"\b(?:last|past|previous)\s+{_NUM}\s+{_UNIT}\b")
_ISO = re.compile(r"\b(\d{4})-(\d{2})-(\d{2})\b")
_MONTH = r"(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|" \
         r"oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
_DAY_MONTH = re.compile(rf"\b(\d{{1,2}})(?:st|nd|rd|th)?\s+(?:of\s+)?{_MONTH}\b\.?(?:,?\s+(\d{{4}})\b)?")
_MONTH_DAY = re.compile(rf"\b{_MONTH}\.?\s+(\d{{1,2}})(?:st|nd|rd|th)?\b(?:,?\s+(\d{{4}})\b)?")
_WEEKDAY = re.compile(r"\b(on|last|since)\s+(" + "|".join(_WEEKDAYS) + r")\b")

_STOP = frozenset(
    """a an the and or but if of to in on at for with about from by as is are was were be been do does did have has had
    i me my we our you your it its this that these those what when where which who why how can could would should will
    ask asked asking say said tell told mention mentioned discuss discussed talk talked question questions doubt doubts
    answer answers answered explain explained earlier previous previously before ago back yesterday today last first
    time times past recent recently old just already ever still correct right true valid now since then change changed
    any anything something all some there here again please day days week weeks month months hour hours minute minutes
    second seconds morning afternoon evening night not no yes than also so far same""".split()) | set(_WEEKDAYS) | set(
    _MONTHS) | {m[:3] for m in _MONTHS}


@dataclass(frozen=True, slots=True)
class TimeRange:
    start: datetime  # UTC, inclusive
    end: datetime  # UTC, exclusive
    label: str


@dataclass(frozen=True, slots=True)
class Recall:
    """What a question about past questions refers to: a time range, some subject words, both or neither."""

    range: TimeRange | None = None
    words: list[str] = field(default_factory=list)


def zone(name: str | None, default: str = "UTC") -> ZoneInfo:
    for n in (name, default):
        try:
            if n:
                return ZoneInfo(n)
        except (KeyError, OSError, ValueError):  # unknown zones raise a KeyError; bad paths the others
            continue
    return ZoneInfo("UTC")


def _number(text: str) -> float:
    return _NUMBERS[text] if text in _NUMBERS else float(text)


def parse_range(text: str, now: datetime, tz: ZoneInfo) -> TimeRange | None:
    """The time a question refers to, or None. Bounds are whole local days unless the phrase is finer."""
    q = text.lower()
    local = now.astimezone(tz)
    midnight = local.replace(hour=0, minute=0, second=0, microsecond=0)

    def out(start: datetime, end: datetime, label: str) -> TimeRange:
        return TimeRange(start.astimezone(UTC), min(end.astimezone(UTC), now.astimezone(UTC)), label)

    def day(start: datetime, label: str) -> TimeRange:
        return out(start, start + DAY, label)

    # Explicit dates win over loose words: in "...on 3 November? Is it still right today?" the date is the subject.
    if m := _ISO.search(q):
        try:
            return day(datetime(int(m[1]), int(m[2]), int(m[3]), tzinfo=tz), m[0])
        except ValueError:
            return None
    dm, md = _DAY_MONTH.search(q), _MONTH_DAY.search(q)
    if dm or md:
        d, month, year = (dm[1], dm[2], dm[3]) if dm else (md[2], md[1], md[3])  # type: ignore[index]
        month_no = next(i for i, name in enumerate(_MONTHS, 1) if name.startswith(month[:3]))
        try:
            when = datetime(int(year or local.year), month_no, int(d), tzinfo=tz)
            if not year and when > local:  # no year given: the most recent such date
                when = when.replace(year=local.year - 1)
            return day(when, f"{when.day} {_MONTHS[month_no - 1].capitalize()} {when.year}")
        except ValueError:
            return None
    if m := _AGO.search(q):
        n, unit = _number(m[1]), _UNITS[m[2]]
        delta = timedelta(seconds=n * unit)
        if unit >= 86400:  # "2 days ago" is that day; "a week ago" is that day, give or take
            pad = {86400: 0, 604800: 2}.get(unit, 5)
            return out(midnight - timedelta(days=round(delta / DAY) + pad),
                       midnight - timedelta(days=round(delta / DAY) - pad - 1), m[0])
        slack = max(delta / 2, timedelta(seconds=90))
        return out(local - delta - slack, local - delta + slack, f"around {m[0]}")
    if m := _WEEKDAY.search(q):
        back = (local.weekday() - _WEEKDAYS.index(m[2])) % 7 or 7
        start = midnight - timedelta(days=back)
        label = f"{m[2].capitalize()} {start:%d %B %Y}"
        return out(start, local, f"since {label}") if m[1] == "since" else day(start, label)
    if "day before yesterday" in q:
        return day(midnight - 2 * DAY, "the day before yesterday")
    if "yesterday" in q:
        return day(midnight - DAY, "yesterday")
    monday = midnight - timedelta(days=local.weekday())
    if "last week" in q:
        return out(monday - 7 * DAY, monday, "last week")
    if "this week" in q:
        return out(monday, local, "this week")
    first = midnight.replace(day=1)
    if "last month" in q:
        return out((first - DAY).replace(day=1), first, "last month")
    if "this month" in q:
        return out(first, local, "this month")
    if m := _LAST_N.search(q):
        return out(local - timedelta(seconds=_number(m[1]) * _UNITS[m[2]]), local, f"the {m[0]}")
    if re.search(r"\btoday\b", q):
        return out(midnight, local, "today")
    return None


def detect_recall(text: str, now: datetime, tz: ZoneInfo) -> Recall | None:
    """None unless the question refers to the learner's own past questions."""
    if not _RECALL.search(text):
        return None
    words: list[str] = []
    for w in re.findall(r"[^\W_][\w'-]*", text.lower()):
        w = w.strip("'-").removesuffix("'s")
        if len(w) > 2 and not w.isdigit() and w not in _STOP and w not in words:
            words.append(w)
    return Recall(parse_range(text, now, tz), words[:8])


def stamp(when: datetime, tz: ZoneInfo) -> str:
    """"Tue 10 November 2026, 19:06", in the learner's time zone."""
    return f"{when.astimezone(tz):%a %d %B %Y, %H:%M}"


def ago(delta: timedelta) -> str:
    minutes = max(0, int(delta.total_seconds() // 60))
    for size, name in ((1440, "day"), (60, "hour"), (1, "minute")):
        if minutes >= size:
            n = minutes // size
            return f"{n} {name}{'' if n == 1 else 's'} ago"
    return "just now"
