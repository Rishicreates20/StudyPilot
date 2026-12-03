"""Error tracking with Sentry. Does nothing unless SENTRY_DSN is set (and sentry-sdk is installed).

Only the learner's id is attached to events, never their email or the request body, and auth headers are scrubbed.
"""

from __future__ import annotations

import logging
from typing import Any

from app.core.config import get_settings

log = logging.getLogger("studypilot.observability")
_enabled = False
_SCRUB_HEADERS = {"authorization", "cookie", "x-supabase-auth", "apikey", "idempotency-key"}


def _before_send(event: dict[str, Any], _hint: dict[str, Any]) -> dict[str, Any] | None:
    request = event.get("request")
    if isinstance(request, dict):
        headers = request.get("headers")
        if isinstance(headers, dict):
            for k in list(headers):
                if k.lower() in _SCRUB_HEADERS:
                    headers[k] = "[Filtered]"
        request.pop("data", None)
        request.pop("cookies", None)
    user = event.get("user")
    if isinstance(user, dict):
        event["user"] = {"id": user["id"]} if "id" in user else {}
    return event


def init_sentry() -> bool:
    """Initialise Sentry once. Returns True when error tracking is on."""
    global _enabled
    if _enabled:
        return True
    settings = get_settings()
    dsn = settings.sentry_dsn.get_secret_value().strip()
    if not dsn:
        return False
    try:
        import sentry_sdk
    except ImportError:
        log.warning("SENTRY_DSN is set but sentry-sdk is not installed; error tracking is off")
        return False
    sentry_sdk.init(
        dsn=dsn,
        environment=settings.environment,
        release=settings.sentry_release or None,
        traces_sample_rate=settings.sentry_traces_sample_rate,
        send_default_pii=False,
        before_send=_before_send,  # type: ignore[arg-type]
    )
    _enabled = True
    log.info("Sentry error tracking on (env=%s)", settings.environment)
    return True


def enabled() -> bool:
    return _enabled


def capture_exception(exc: BaseException) -> None:
    if not _enabled:
        return
    import sentry_sdk

    sentry_sdk.capture_exception(exc)


def capture_message(message: str, level: str = "warning", **tags: str) -> None:
    if not _enabled:
        return
    import sentry_sdk

    with sentry_sdk.new_scope() as scope:
        for k, v in tags.items():
            scope.set_tag(k, v)
        sentry_sdk.capture_message(message, level=level)  # type: ignore[arg-type]


def set_user(user_id: str) -> None:
    if not _enabled:
        return
    import sentry_sdk

    sentry_sdk.set_user({"id": user_id})
