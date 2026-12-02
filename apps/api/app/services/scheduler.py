"""Spaced-repetition schedulers: FSRS (FSRS-5 default parameters, long-term model) and SM-2
(Anki-style 4-button variant).

Both are pure functions over a CardState so they are easy to unit test and audit. Ratings match the
frontend's RatingDock: again / hard / good / easy. "Again" re-queues the card for the same session
(10 minutes), which the dock labels "< 1 hr".
"""

from __future__ import annotations

import math
from dataclasses import asdict, dataclass, replace
from datetime import datetime, timedelta
from typing import Literal

Rating = Literal["again", "hard", "good", "easy"]
GRADE: dict[str, int] = {"again": 1, "hard": 2, "good": 3, "easy": 4}
RELEARN_DELAY = timedelta(minutes=10)
MAX_INTERVAL_DAYS = 36500.0


@dataclass(frozen=True, slots=True)
class CardState:
    state: str = "new"  # new | learning | review | relearning
    interval_days: float = 0.0
    stability: float | None = None
    difficulty: float | None = None
    ease_factor: float = 2.5
    repetitions: int = 0
    lapses: int = 0
    last_reviewed_at: datetime | None = None
    due_at: datetime | None = None

    def as_dict(self) -> dict:
        d = asdict(self)
        for k in ("last_reviewed_at", "due_at"):
            d[k] = d[k].isoformat() if d[k] else None
        return d


# ---------------------------------------------------------------------------------------------- FSRS
FSRS_W = (
    0.4072, 1.1829, 3.1262, 15.4722, 7.2102, 0.5316, 1.0651, 0.0234, 1.616, 0.1544, 1.0824, 1.9813,
    0.0953, 0.2975, 2.2042, 0.2407, 2.9466,
)
DECAY = -0.5
FACTOR = 0.9 ** (1 / DECAY) - 1  # = 19/81


def _clamp_d(d: float) -> float:
    return min(10.0, max(1.0, d))


def fsrs_retrievability(elapsed_days: float, stability: float) -> float:
    return (1 + FACTOR * elapsed_days / stability) ** DECAY


def fsrs_interval(stability: float, desired_retention: float = 0.9) -> float:
    days = stability / FACTOR * (desired_retention ** (1 / DECAY) - 1)
    return min(MAX_INTERVAL_DAYS, max(1.0, round(days)))


def _init_difficulty(g: int) -> float:
    w = FSRS_W
    return _clamp_d(w[4] - math.exp(w[5] * (g - 1)) + 1)


def fsrs_review(card: CardState, rating: Rating, now: datetime, desired_retention: float = 0.9) -> CardState:
    w = FSRS_W
    g = GRADE[rating]
    if card.stability is None or card.difficulty is None or card.state == "new":
        s = w[g - 1]
        d = _init_difficulty(g)
        if g == 1:
            return replace(card, state="learning", stability=s, difficulty=d, interval_days=0.0,
                           repetitions=0, last_reviewed_at=now, due_at=now + RELEARN_DELAY)
        ivl = fsrs_interval(s, desired_retention)
        if g == 4:
            ivl = max(ivl, 4.0)
        return replace(card, state="review", stability=s, difficulty=d, interval_days=ivl, repetitions=1,
                       last_reviewed_at=now, due_at=now + timedelta(days=ivl))

    elapsed = max(0.0, (now - card.last_reviewed_at).total_seconds() / 86400) if card.last_reviewed_at else 0.0
    s, d = card.stability, card.difficulty
    r = fsrs_retrievability(elapsed, s)
    # Difficulty update with mean reversion towards the "easy" initial difficulty.
    delta = -w[6] * (g - 3)
    d_new = d + delta * (10 - d) / 9
    d_new = _clamp_d(w[7] * _init_difficulty(4) + (1 - w[7]) * d_new)

    if g == 1:
        s_new = w[11] * d ** -w[12] * ((s + 1) ** w[13] - 1) * math.exp(w[14] * (1 - r))
        s_new = min(s_new, s)
        return replace(card, state="relearning", stability=s_new, difficulty=d_new, interval_days=0.0,
                       lapses=card.lapses + 1, repetitions=0, last_reviewed_at=now, due_at=now + RELEARN_DELAY)

    hard_penalty = w[15] if g == 2 else 1.0
    easy_bonus = w[16] if g == 4 else 1.0
    s_new = s * (1 + math.exp(w[8]) * (11 - d) * s ** -w[9] * (math.exp(w[10] * (1 - r)) - 1)
                 * hard_penalty * easy_bonus)
    ivl = fsrs_interval(s_new, desired_retention)
    prev = card.interval_days or 0.0
    # Keep the button order meaningful: hard <= good <= easy, and a successful review never shrinks below 1d.
    if g == 3:
        ivl = max(ivl, prev + 1 if card.state == "review" else ivl)
    if g == 4:
        ivl = max(ivl, prev + 2 if card.state == "review" else ivl, 4.0)
    ivl = min(MAX_INTERVAL_DAYS, ivl)
    return replace(card, state="review", stability=s_new, difficulty=d_new, interval_days=ivl,
                   repetitions=card.repetitions + 1, last_reviewed_at=now, due_at=now + timedelta(days=ivl))


# ---------------------------------------------------------------------------------------------- SM-2
def sm2_review(card: CardState, rating: Rating, now: datetime) -> CardState:
    """SuperMemo-2 with Anki's 4-button mapping (again=q1, hard=q3, good=q4, easy=q5)."""
    q = {"again": 1, "hard": 3, "good": 4, "easy": 5}[rating]
    ef = card.ease_factor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))
    ef = max(1.3, round(ef, 2))
    if q < 3:
        return replace(card, state="relearning" if card.repetitions else "learning", ease_factor=ef,
                       repetitions=0, interval_days=0.0, lapses=card.lapses + (1 if card.repetitions else 0),
                       last_reviewed_at=now, due_at=now + RELEARN_DELAY)
    reps = card.repetitions + 1
    if reps == 1:
        ivl = 1.0 if q < 5 else 4.0
    elif reps == 2:
        ivl = 6.0 if q < 5 else 8.0
    else:
        base = max(card.interval_days, 1.0)
        mult = {3: 1.2, 4: ef, 5: ef * 1.3}[q]
        ivl = round(base * mult)
    ivl = min(MAX_INTERVAL_DAYS, max(1.0, ivl))
    return replace(card, state="review", ease_factor=ef, repetitions=reps, interval_days=ivl,
                   last_reviewed_at=now, due_at=now + timedelta(days=ivl))


def review(card: CardState, rating: Rating, now: datetime, scheduler: str = "fsrs",
           desired_retention: float = 0.9) -> CardState:
    if scheduler == "sm2":
        return sm2_review(card, rating, now)
    return fsrs_review(card, rating, now, desired_retention)


def preview_intervals(card: CardState, now: datetime, scheduler: str = "fsrs",
                      desired_retention: float = 0.9) -> dict[str, str]:
    """Labels for the RatingDock buttons, e.g. {"again": "< 1 hr", "hard": "2d", ...}."""
    out = {}
    for r in ("again", "hard", "good", "easy"):
        nxt = review(card, r, now, scheduler, desired_retention)  # type: ignore[arg-type]
        out[r] = "< 1 hr" if nxt.interval_days < 1 else f"{int(nxt.interval_days)}d"
    return out
