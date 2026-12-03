"""Explainable resource ranking (blueprint v1.1 section 04).

Pure functions, no I/O. Candidate score = 30% topic relevance + 20% source confidence + 15% level fit + 10% language
fit + 10% format/time fit + 10% freshness/availability + 5% learner feedback. The weights are the blueprint's starting
proposal, not a validated model: score components are logged with each recommendation so they can be tuned later.

Badges and match reasons are only produced from metadata that is actually present; nothing is estimated.
"""

from __future__ import annotations

import re
import unicodedata
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

WEIGHTS: dict[str, float] = {
    "relevance": 0.30, "source": 0.20, "level": 0.15, "language": 0.10, "time": 0.10, "freshness": 0.10,
    "feedback": 0.05,
}
LEVELS = ("beginner", "intermediate", "advanced")
LANGUAGE_NAMES = {"en": "English", "hi": "Hindi", "or": "Odia"}
DURATION_BUCKETS: dict[str, tuple[int, int | None]] = {
    "under_10": (0, 600), "10_30": (600, 1800), "30_60": (1800, 3600), "full_course": (3600, None),
}
EXCLUDED_STATUSES = frozenset({"unavailable", "suppressed", "blocked"})
NEGATIVE_FEEDBACK = frozenset({"broken", "low_quality", "unsuitable", "outdated", "misleading", "irrelevant"})
MAX_PER_CREATOR = 2
MIN_RELEVANCE = 0.12  # below this an item is treated as clearly off-topic

_STOP = frozenset("""a an and are as at be by for from how in into is it of on or the to what with your you
introduction intro part lecture lec video tutorial course class chapter lesson full complete basics basic
""".split())
_WORD = re.compile(r"\w+", re.UNICODE)


def tokens(text: str | None) -> set[str]:
    if not text:
        return set()
    norm = unicodedata.normalize("NFKC", text).casefold()
    return {w for w in _WORD.findall(norm) if (len(w) > 1 or not w.isascii()) and w not in _STOP}


@dataclass(slots=True)
class Candidate:
    id: uuid.UUID
    resource_type: str
    title: str
    description: str | None
    creator_name: str | None
    creator_key: str | None
    duration_seconds: int | None
    language: str | None
    captions_available: bool | None
    level: str | None
    access_type: str
    availability_status: str
    last_checked_at: datetime | None
    published_at: datetime | None
    source_code: str
    source_name: str
    source_category: str
    trust_tier: int
    verified_official: str | None = None  # provider name when the creator is a verified official channel
    provider_rank: int | None = None      # position in a live provider search, 1-based
    map_relevance: float | None = None    # reviewed/previous topic mapping score
    syllabus_reference: str | None = None
    negative_reports: int = 0
    helpful_reports: int = 0


@dataclass(slots=True)
class Context:
    topic_title: str
    topic_text: str                       # title + objective + module, used for relevance
    level: str | None = None
    language: str | None = None
    minutes_available: int | None = None
    time_sensitive: bool = False
    now: datetime = field(default_factory=lambda: datetime.now(UTC))


@dataclass(slots=True)
class Filters:
    types: frozenset[str] = frozenset()
    languages: frozenset[str] = frozenset()   # "en" | "hi" | "or" | "other"
    levels: frozenset[str] = frozenset()
    duration: str | None = None
    source_categories: frozenset[str] = frozenset()
    access: frozenset[str] = frozenset()


@dataclass(slots=True)
class Scored:
    candidate: Candidate
    score: float
    components: dict[str, float]
    match_reason: str
    badges: list[str]


# ------------------------------------------------------------------------------------------------ eligibility
def _lang_bucket(lang: str | None) -> str | None:
    if not lang:
        return None
    base = lang.split("-")[0].lower()
    return base if base in LANGUAGE_NAMES else "other"


def passes_filters(c: Candidate, f: Filters) -> bool:
    """Filters only match on known metadata: an item with an unknown value is excluded from a filtered view."""
    if c.availability_status in EXCLUDED_STATUSES:
        return False
    if f.types and c.resource_type not in f.types:
        return False
    if f.languages and _lang_bucket(c.language) not in f.languages:
        return False
    if f.levels and c.level not in f.levels:
        return False
    if f.source_categories and c.source_category not in f.source_categories:
        return False
    if f.access and c.access_type not in f.access:
        return False
    if f.duration:
        lo, hi = DURATION_BUCKETS[f.duration]
        d = c.duration_seconds
        if d is None or d < lo or (hi is not None and d >= hi):
            return False
    return True


# ------------------------------------------------------------------------------------------------ components
def relevance(c: Candidate, ctx: Context) -> float:
    topic = tokens(ctx.topic_text)
    title_topic = tokens(ctx.topic_title)
    if not topic:
        return 0.5
    title = tokens(c.title)
    body = tokens(c.description) | tokens(c.creator_name)
    coverage = (0.7 * len(topic & title) + 0.3 * len(topic & body)) / len(topic)
    title_cover = len(title_topic & title) / len(title_topic) if title_topic else 0.0
    score = max(coverage, title_cover)
    if ctx.topic_title and ctx.topic_title.casefold() in c.title.casefold():
        score = max(score, 0.95)
    if c.provider_rank is not None:  # the provider's own ranking is a weak relevance prior
        score = 0.8 * score + 0.2 * (1.0 / (1.0 + (c.provider_rank - 1) / 5.0))
    if c.map_relevance is not None:
        score = max(score, c.map_relevance)
    return min(1.0, score)


def source_confidence(c: Candidate) -> float:
    if c.verified_official:
        return 1.0
    return {1: 1.0, 2: 0.7, 3: 0.4}.get(c.trust_tier, 0.4)


def level_fit(c: Candidate, ctx: Context) -> float:
    if not c.level or not ctx.level or ctx.level not in LEVELS or c.level not in LEVELS:
        return 0.5
    gap = abs(LEVELS.index(c.level) - LEVELS.index(ctx.level))
    return (1.0, 0.5, 0.0)[gap]


def language_fit(c: Candidate, ctx: Context) -> float:
    have = _lang_bucket(c.language)
    if have is None or not ctx.language:
        return 0.5
    return 1.0 if have == ctx.language else 0.2


def time_fit(c: Candidate, ctx: Context) -> float:
    if c.duration_seconds is None:
        return 0.6 if c.resource_type != "video" else 0.5
    if not ctx.minutes_available:
        return 0.6
    budget = ctx.minutes_available * 60
    if c.duration_seconds <= budget:
        return 1.0
    if c.duration_seconds <= 2 * budget:
        return 0.6
    return 0.25


def freshness(c: Candidate, ctx: Context) -> float:
    score = {"available": 1.0}.get(c.availability_status, 0.6)
    if c.last_checked_at is None or ctx.now - c.last_checked_at > timedelta(days=30):
        score *= 0.8
    # Timeless fundamentals aren't penalised for age; only fast-moving subjects are.
    if ctx.time_sensitive and c.published_at and ctx.now - c.published_at > timedelta(days=5 * 365):
        score *= 0.7
    return score


def feedback_score(c: Candidate) -> float:
    return max(0.0, min(1.0, 0.5 + 0.1 * min(c.helpful_reports, 5) - 0.25 * min(c.negative_reports, 2)))


def components(c: Candidate, ctx: Context) -> dict[str, float]:
    return {
        "relevance": round(relevance(c, ctx), 4), "source": round(source_confidence(c), 4),
        "level": round(level_fit(c, ctx), 4), "language": round(language_fit(c, ctx), 4),
        "time": round(time_fit(c, ctx), 4), "freshness": round(freshness(c, ctx), 4),
        "feedback": round(feedback_score(c), 4),
    }


def total(parts: dict[str, float]) -> float:
    return round(sum(WEIGHTS[k] * v for k, v in parts.items()), 5)


# ------------------------------------------------------------------------------------------------ explanations
def describe_duration(seconds: int) -> str:
    minutes = max(1, round(seconds / 60))
    if minutes < 90:
        return f"About {minutes} minutes"
    return f"About {round(minutes / 60, 1):g} hours"


def explain(c: Candidate, parts: dict[str, float], ctx: Context) -> tuple[str, list[str]]:
    if c.syllabus_reference:
        reason = f"Matches {c.syllabus_reference}"
    elif parts["relevance"] >= 0.5:
        reason = f"Matches this topic: {ctx.topic_title}"
    else:
        reason = f"Related to {ctx.topic_title}"
    badges: list[str] = []
    if c.verified_official:
        badges.append(f"Official {c.verified_official} {'video' if c.resource_type == 'video' else 'resource'}")
    elif c.trust_tier == 1 and c.source_category == "official":
        badges.append(f"Official {c.source_name} {c.resource_type}")
    if c.level == "beginner":
        badges.append("Beginner friendly")
    lang = _lang_bucket(c.language)
    if lang in LANGUAGE_NAMES:
        badges.append(f"{LANGUAGE_NAMES[lang]} {'lecture' if c.resource_type == 'video' else c.resource_type}")
    if c.captions_available:
        badges.append("Captions available")
    if c.duration_seconds:
        badges.append(describe_duration(c.duration_seconds))
    if c.access_type == "free":
        badges.append("Free")
    return reason, badges


# ------------------------------------------------------------------------------------------------ pipeline
def rank(candidates: list[Candidate], ctx: Context, filters: Filters, limit: int) -> list[Scored]:
    seen: set[uuid.UUID] = set()
    scored: list[Scored] = []
    for c in candidates:
        if c.id in seen or not passes_filters(c, filters):
            continue
        seen.add(c.id)
        parts = components(c, ctx)
        if parts["relevance"] < MIN_RELEVANCE:
            continue
        reason, badges = explain(c, parts, ctx)
        scored.append(Scored(c, total(parts), parts, reason, badges))
    scored.sort(key=lambda s: (-s.score, s.candidate.title))
    return diversify(scored, limit)


def diversify(scored: list[Scored], limit: int) -> list[Scored]:
    """One primary match plus alternatives: at most MAX_PER_CREATOR items per creator, and one non-video resource
    when an eligible one exists."""
    picked: list[Scored] = []
    per_creator: dict[str, int] = {}
    for s in scored:
        key = (s.candidate.creator_key or s.candidate.creator_name or s.candidate.source_code).casefold()
        if per_creator.get(key, 0) >= MAX_PER_CREATOR:
            continue
        per_creator[key] = per_creator.get(key, 0) + 1
        picked.append(s)
        if len(picked) == limit:
            break
    if picked and all(s.candidate.resource_type == "video" for s in picked):
        non_video = next((s for s in scored if s.candidate.resource_type != "video"), None)
        if non_video is not None:
            if len(picked) == limit:
                picked[-1] = non_video
            else:
                picked.append(non_video)
    return picked
