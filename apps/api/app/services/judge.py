"""Client for the Code+ judge (github.com/Rishicreates20/Runbox_22026, judge/), which runs code inside runbox.

StudyPilot's server calls `POST /run` with the shared `X-Judge-Key`; the key never reaches the browser. With no
JUDGE_URL set, code running is off and the practice screens say so instead of failing.
"""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass
from typing import Any

import httpx

from app.core.config import get_settings
from app.core.errors import AppError

log = logging.getLogger("studypilot.judge")

_HEALTH_TTL = 30.0
_health: tuple[float, bool] | None = None


class JudgeOffline(AppError):
    status_code = 503
    code = "JUDGE_OFFLINE"
    message = ("Running code is switched off for now. Your code is kept on this device, so you can run it once "
               "it's back.")
    retryable = False


class JudgeUnavailable(AppError):
    status_code = 503
    code = "JUDGE_UNAVAILABLE"
    message = "We couldn't reach the code runner. Try again in a minute."
    retryable = True


class JudgeBusy(AppError):
    status_code = 429
    code = "JUDGE_BUSY"
    message = "A lot of code is running right now. Try again in a few seconds."
    retryable = True


@dataclass(frozen=True)
class JudgeCase:
    input: str
    output: str | None = None  # None: just run it, nothing to compare


def configured() -> bool:
    return bool(get_settings().judge_url.strip())


def _base() -> str:
    return get_settings().judge_url.strip().rstrip("/")


def _headers(user: str | None = None) -> dict[str, str]:
    key = get_settings().judge_api_key.get_secret_value()
    h = {"Content-Type": "application/json"}
    if key:
        h["X-Judge-Key"] = key
        # The judge limits each owner to 2 runs at a time; without this every learner shares one owner, "app".
        if user:
            h["X-Judge-User"] = user
    return h


async def online() -> bool:
    """Whether the judge answers its health check. Cached for 30 s so list screens don't ping it every time."""
    global _health
    if not configured():
        return False
    now = time.monotonic()
    if _health and now - _health[0] < _HEALTH_TTL:
        return _health[1]
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            r = await client.get(f"{_base()}/health")
        ok = r.status_code == 200 and bool(r.json().get("ok", True))
    except (httpx.HTTPError, ValueError):
        ok = False
    _health = (now, ok)
    return ok


def _mark(ok: bool) -> None:
    global _health
    _health = (time.monotonic(), ok)


async def run(language: str, source: str, cases: list[JudgeCase], user: str | None = None) -> dict[str, Any]:
    """Compile once and run every case. Returns the judge's RunReport: {verdict, compileOutput?, cases: [...]}."""
    if not configured():
        raise JudgeOffline()
    body = {"language": language, "source": source,
            "cases": [{"input": c.input, "output": c.output or ""} for c in cases]}
    try:
        async with httpx.AsyncClient(timeout=get_settings().judge_timeout_seconds) as client:
            r = await client.post(f"{_base()}/run", json=body, headers=_headers(user))
    except httpx.TimeoutException as exc:
        log.warning("judge timed out: %s", exc)
        raise JudgeUnavailable("The code runner took too long to answer. Try again in a minute.") from exc
    except httpx.HTTPError as exc:
        log.warning("judge unreachable: %s", exc)
        _mark(False)
        raise JudgeUnavailable() from exc
    _mark(True)
    if r.status_code == 200:
        try:
            report = r.json()
        except ValueError as exc:
            raise JudgeUnavailable() from exc
        if not isinstance(report, dict) or "verdict" not in report:
            raise JudgeUnavailable()
        return report
    message = ""
    try:
        message = str(r.json().get("error") or r.json().get("message") or "")
    except (ValueError, AttributeError):
        pass
    if r.status_code in (429, 503):
        raise JudgeBusy(headers={"Retry-After": "5"})
    if r.status_code in (400, 413) and message:
        raise AppError(message, code="CODE_REJECTED", status_code=400)
    # 401/403 mean JUDGE_API_KEY doesn't match the judge's: a deployment problem, not the learner's.
    log.error("judge answered %s: %s", r.status_code, message[:200])
    raise JudgeUnavailable()
