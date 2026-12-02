from datetime import UTC, datetime, timedelta

from app.services.scheduler import CardState, fsrs_interval, preview_intervals, review, sm2_review

NOW = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)


def test_fsrs_new_card_button_order():
    card = CardState()
    ivl = {r: review(card, r, NOW).interval_days for r in ("again", "hard", "good", "easy")}
    assert ivl["again"] == 0
    assert 1 <= ivl["hard"] <= ivl["good"] <= ivl["easy"]
    again = review(card, "again", NOW)
    assert again.state == "learning" and again.due_at == NOW + timedelta(minutes=10)


def test_fsrs_successful_reviews_grow_intervals():
    card = review(CardState(), "good", NOW)
    prev = card.interval_days
    t = NOW
    for _ in range(4):
        t = card.due_at
        card = review(card, "good", t)
        assert card.interval_days > prev
        prev = card.interval_days
    assert card.state == "review" and card.repetitions == 5


def test_fsrs_lapse_reduces_stability_and_relearns():
    card = review(review(CardState(), "good", NOW), "good", NOW + timedelta(days=3))
    lapsed = review(card, "again", card.due_at)
    assert lapsed.state == "relearning"
    assert lapsed.lapses == 1
    assert lapsed.stability < card.stability
    assert lapsed.due_at - card.due_at == timedelta(minutes=10)


def test_fsrs_difficulty_stays_in_range():
    card = review(CardState(), "again", NOW)
    for _ in range(20):
        card = review(card, "again", card.due_at)
        assert 1.0 <= card.difficulty <= 10.0
    for _ in range(20):
        card = review(card, "easy", card.due_at)
        assert 1.0 <= card.difficulty <= 10.0


def test_fsrs_interval_equals_stability_at_90_percent():
    assert fsrs_interval(10.0, 0.9) == 10
    assert fsrs_interval(10.0, 0.8) > 10


def test_sm2_classic_sequence():
    c = sm2_review(CardState(), "good", NOW)
    assert c.interval_days == 1 and c.repetitions == 1
    c = sm2_review(c, "good", NOW + timedelta(days=1))
    assert c.interval_days == 6
    c = sm2_review(c, "good", NOW + timedelta(days=7))
    assert c.interval_days == round(6 * c.ease_factor)


def test_sm2_ease_floor_and_lapse():
    c = CardState(ease_factor=1.3, repetitions=3, interval_days=10, state="review")
    lapsed = sm2_review(c, "again", NOW)
    assert lapsed.ease_factor == 1.3
    assert lapsed.repetitions == 0 and lapsed.interval_days == 0 and lapsed.lapses == 1


def test_preview_labels_match_rating_dock_format():
    labels = preview_intervals(CardState(), NOW)
    assert labels["again"] == "< 1 hr"
    for k in ("hard", "good", "easy"):
        assert labels[k].endswith("d") and int(labels[k][:-1]) >= 1
