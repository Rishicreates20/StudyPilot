"""Sentry wiring: off without a DSN, and events never carry tokens, bodies or emails."""

from app.core import observability


def test_sentry_is_off_without_dsn():
    assert observability.init_sentry() is False
    assert observability.enabled() is False
    observability.capture_exception(RuntimeError("ignored"))  # no-op, no error
    observability.set_user("abc")


def test_before_send_scrubs_secrets_and_pii():
    event = {
        "request": {"headers": {"Authorization": "Bearer secret", "User-Agent": "x", "Cookie": "a=b"},
                    "data": {"text": "learner notes"}, "cookies": {"a": "b"}},
        "user": {"id": "u1", "email": "someone@example.com", "ip_address": "1.2.3.4"},
    }
    out = observability._before_send(event, {})
    assert out["request"]["headers"]["Authorization"] == "[Filtered]"
    assert out["request"]["headers"]["Cookie"] == "[Filtered]"
    assert out["request"]["headers"]["User-Agent"] == "x"
    assert "data" not in out["request"] and "cookies" not in out["request"]
    assert out["user"] == {"id": "u1"}
