from datetime import UTC, datetime, timedelta

from app.services.mastery import AttemptEvidence, band_for, compute_mastery

NOW = datetime(2026, 12, 1, tzinfo=UTC)


def ev(score: float, q: int = 3, days_ago: float = 0, i: int = 0) -> AttemptEvidence:
    return AttemptEvidence(f"a{i}", score, q, NOW - timedelta(days=days_ago))


def test_bands_match_design_system_thresholds():
    assert band_for(None) == "not-assessed"
    assert band_for(0) == "not-assessed"
    assert band_for(1) == "developing"
    assert band_for(69.99) == "developing"
    assert band_for(70) == "competent"
    assert band_for(84.9) == "competent"
    assert band_for(85) == "mastered"


def test_no_evidence_is_not_assessed():
    r = compute_mastery([], NOW)
    assert r.score == 0 and r.band == "not-assessed" and r.confidence == 0


def test_single_short_quiz_is_not_mastery():
    r = compute_mastery([ev(100)], NOW)
    assert r.score == 50 and r.band == "developing" and r.confidence == 0.5


def test_two_perfect_quizzes_reach_mastery():
    r = compute_mastery([ev(100, i=1), ev(100, i=2)], NOW)
    assert r.score == 100 and r.band == "mastered" and r.questions_answered == 6


def test_recent_attempts_weigh_more():
    old_bad_new_good = compute_mastery([ev(0, days_ago=60, i=1), ev(100, i=2)], NOW)
    old_good_new_bad = compute_mastery([ev(100, days_ago=60, i=1), ev(0, i=2)], NOW)
    assert old_bad_new_good.score > 70 > old_good_new_bad.score


def test_all_wrong_is_developing_not_unassessed():
    r = compute_mastery([ev(0, i=1), ev(0, i=2)], NOW)
    assert r.score == 0 and r.band == "developing"


def test_evidence_is_recorded():
    r = compute_mastery([ev(80, i=7)], NOW)
    assert r.evidence["method"] == "mastery.v1"
    assert r.evidence["attempts"][0]["attempt_id"] == "a7"
