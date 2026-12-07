"""Syllabus parsing and topic <-> unit matching. Pure functions, no AI: matching is deterministic, free and explainable,
and learners correct it with manual links."""

from __future__ import annotations

import re
from dataclasses import dataclass, field

MAX_UNITS = 200
MAX_KEYWORDS = 40

_CODE = re.compile(
    r"^(?P<code>(?:unit|chapter|ch|module|section|part|paper|topic|lesson|week|block)\.?\s*[0-9ivxlcdm]{1,6}[a-z]?)"
    r"(?:\s*[:.\-–—)]+\s*|\s+|$)(?P<rest>.*)$", re.I)
_NUM = re.compile(r"^(?P<code>\d{1,3}(?:\.\d{1,3})*)[.)]?\s+(?P<rest>.+)$")
_BULLET = re.compile(r"^[-*•·▪◦–>]+\s*")
_HEADING = re.compile(r"\b(syllabus|curriculum|course (outline|content)|table of contents|contents)\s*:?$", re.I)
_TOKEN = re.compile(r"[a-z][a-z0-9+#]*")

STOPWORDS = frozenset("""
a an and the of in on to for with by from at as or vs its their into using use via is are be how what why
introduction intro basics basic fundamental fundamentals overview part chapter unit module section topic lesson
week paper block concept concepts principle principles theory study i ii iii iv v vi
""".split())


@dataclass
class ParsedUnit:
    title: str
    code: str | None = None
    keywords: list[str] = field(default_factory=list)


def _split_keywords(text: str) -> list[str]:
    return [k.strip(" .") for k in re.split(r"[,;|]", text) if k.strip(" .")]


def _add_keywords(unit: ParsedUnit, words: list[str]) -> None:
    for w in words:
        w = w[:80]
        if w and w.lower() not in (k.lower() for k in unit.keywords) and len(unit.keywords) < MAX_KEYWORDS:
            unit.keywords.append(w)


def parse_outline(text: str) -> list[ParsedUnit]:
    """One unit per line. Indented or bulleted lines under a unit, and numbered sub-items such as `1.2`, become that
    unit's sub-topics (keywords). `Unit 3: Optics: reflection, refraction` gives title "Optics" with two keywords."""
    units: list[ParsedUnit] = []
    last_header = False  # was the last unit a plain (non-bulleted, non-indented) line?
    for raw in text.replace("\t", "    ").splitlines():
        if not raw.strip():
            continue
        indent = len(raw) - len(raw.lstrip(" "))
        line = raw.strip()
        bullet = bool(_BULLET.match(line))
        line = _BULLET.sub("", line).strip()
        if not line:
            continue
        code, rest = None, line
        m = _CODE.match(line) or _NUM.match(line)
        if m:
            code, rest = m.group("code").strip(), m.group("rest").strip()
        if code is None and _HEADING.search(line):
            continue
        sub = units and last_header and (indent >= 2 or bullet or (code is not None and "." in code))
        if sub:
            _add_keywords(units[-1], _split_keywords(f"{rest}"))
            continue
        title, kws = rest, []
        if ":" in rest:
            head, _, tail = rest.partition(":")
            if head.strip():
                title, kws = head.strip(), _split_keywords(tail)
        title = (title or code or "").strip(" .-")[:300]
        if not title:
            continue
        if code and code[0].isalpha():
            code = code[0].upper() + code[1:]
        u = ParsedUnit(title=title, code=code[:40] if code else None)
        _add_keywords(u, kws)
        units.append(u)
        last_header = not bullet and indent < 2
        if len(units) >= MAX_UNITS:
            break
    return units


def _stem(tok: str) -> str:
    for suf, keep in (("ical", "ic"), ("ies", "y"), ("sses", "ss"), ("es", ""), ("s", "")):
        if tok.endswith(suf) and len(tok) - len(suf) >= 4 and not tok.endswith("ss"):
            return tok[: -len(suf)] + keep
    return tok


def tokens(text: str) -> list[str]:
    return [_stem(t) for t in _TOKEN.findall(text.lower()) if t not in STOPWORDS and len(t) > 1]


def _same(a: str, b: str) -> bool:
    if a == b:
        return True
    n = 7
    return len(a) >= n and len(b) >= n and a[:n] == b[:n]


def _covered(words: list[str], pool: list[str]) -> int:
    return sum(1 for w in words if any(_same(w, p) for p in pool))


def score(unit_title: str, unit_keywords: list[str], topic_title: str, topic_objective: str = "") -> float:
    """0..1: how well a roadmap topic fits a syllabus unit."""
    u = list(dict.fromkeys(tokens(unit_title)))
    t = tokens(topic_title)
    o = tokens(topic_objective)
    best = 0.0
    if u:
        hit_t = _covered(u, t)
        hit_o = _covered([w for w in u if not any(_same(w, x) for x in t)], o)
        best = (hit_t + 0.6 * hit_o) / len(u)
    # A sub-topic named in the topic title is strong evidence; one only in the objective is weak on its own.
    hits = 0.0
    for kw in unit_keywords:
        k = tokens(kw)
        if k and _covered(k, t) == len(k):
            hits += 2
        elif k and _covered(k, t + o) == len(k):
            hits += 0.5
    if hits:
        best = max(best, min(0.9, 0.4 + 0.15 * hits))
    return round(min(best, 1.0), 4)


THRESHOLD = 0.5


def match(units: list[tuple[object, str, list[str]]], topics: list[tuple[object, str, str]]
          ) -> dict[object, list[tuple[object, float]]]:
    """units: (unit_id, title, keywords); topics: (topic_id, title, objective). Each topic goes to its best unit,
    plus any other unit scoring within 85% of it. Returns {unit_id: [(topic_id, score)]}."""
    out: dict[object, list[tuple[object, float]]] = {uid: [] for uid, _, _ in units}
    for tid, ttitle, obj in topics:
        scored = [(uid, score(ut, kw, ttitle, obj)) for uid, ut, kw in units]
        top = max((s for _, s in scored), default=0.0)
        if top < THRESHOLD:
            continue
        for uid, s in scored:
            if s >= THRESHOLD and s >= 0.85 * top:
                out[uid].append((tid, s))
    return out
