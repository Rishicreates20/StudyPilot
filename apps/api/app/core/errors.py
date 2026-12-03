"""Standard error envelope.

Every error response has this shape (merges the blueprint's correlation_id/retryable contract with the build
prompt's success/details/metadata contract):

    {
      "success": false,
      "error": {
        "code": "RESOURCE_NOT_FOUND",
        "message": "...",
        "details": [{"field": "quiz_id", "issue": "..."}],
        "correlation_id": "req_8f93a102b4",
        "retryable": false
      },
      "metadata": {"timestamp": "2026-12-02T08:30:00Z", "request_id": "req_8f93a102b4"}
    }
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.context import get_request_id
from app.core.observability import capture_exception, capture_message

log = logging.getLogger("studypilot.errors")


class AppError(Exception):
    status_code: int = 400
    code: str = "BAD_REQUEST"
    message: str = "The request could not be processed."
    retryable: bool = False

    def __init__(
        self,
        message: str | None = None,
        *,
        code: str | None = None,
        status_code: int | None = None,
        details: list[dict[str, str]] | None = None,
        retryable: bool | None = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        self.message = message or self.message
        self.code = code or self.code
        self.status_code = status_code or self.status_code
        self.details = details or []
        if retryable is not None:
            self.retryable = retryable
        self.headers = headers
        super().__init__(self.message)


class NotFoundError(AppError):
    status_code = 404
    code = "RESOURCE_NOT_FOUND"
    message = "The requested resource does not exist or access is denied."


class AuthError(AppError):
    status_code = 401
    code = "UNAUTHENTICATED"
    message = "Sign in again to continue."


class ForbiddenError(AppError):
    status_code = 403
    code = "FORBIDDEN"
    message = "You don't have access to this resource."


class ConflictError(AppError):
    status_code = 409
    code = "CONFLICT"
    message = "The resource is in a state that does not allow this action."


class ValidationFailed(AppError):
    status_code = 422
    code = "VALIDATION_FAILED"
    message = "Some fields are invalid."


class RateLimited(AppError):
    status_code = 429
    code = "RATE_LIMITED"
    message = "Too many requests. Wait a moment and try again."
    retryable = True


class DailyLimitReached(AppError):
    """A per-learner (or app-wide) daily allowance is used up. Not retryable until `Retry-After`."""

    status_code = 429
    code = "DAILY_LIMIT_REACHED"
    message = "You've reached today's limit for this. It resets at midnight."
    retryable = False


class QuotaExceeded(AppError):
    status_code = 403
    code = "QUOTA_EXCEEDED"
    message = "You've reached the limit for this action on your plan."


class UpstreamUnavailable(AppError):
    status_code = 503
    code = "UPSTREAM_UNAVAILABLE"
    message = "A service we depend on is unavailable. Try again shortly."
    retryable = True


class AIGenerationError(AppError):
    status_code = 502
    code = "AI_GENERATION_FAILED"
    message = "We couldn't generate this right now. Try again."
    retryable = True


class PromptInjectionDetected(AppError):
    status_code = 422
    code = "UNSAFE_INPUT"
    message = "This text looks like it is trying to change how StudyPilot works, so we didn't process it."


class NotConfigured(AppError):
    status_code = 503
    code = "FEATURE_NOT_CONFIGURED"
    message = "This feature is not configured on the server."


def _envelope(
    status: int, code: str, message: str, details: list[dict[str, Any]] | None, retryable: bool
) -> dict[str, Any]:
    rid = get_request_id()
    return {
        "success": False,
        "error": {
            "code": code,
            "message": message,
            "details": details or [],
            "correlation_id": rid,
            "retryable": retryable,
        },
        "metadata": {"timestamp": datetime.now(UTC).isoformat().replace("+00:00", "Z"), "request_id": rid},
    }


def error_response(
    status: int,
    code: str,
    message: str,
    details: list[dict[str, Any]] | None = None,
    retryable: bool = False,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    return JSONResponse(
        status_code=status, content=_envelope(status, code, message, details, retryable), headers=headers
    )


_HTTP_CODES = {
    400: "BAD_REQUEST",
    401: "UNAUTHENTICATED",
    403: "FORBIDDEN",
    404: "RESOURCE_NOT_FOUND",
    405: "METHOD_NOT_ALLOWED",
    409: "CONFLICT",
    413: "PAYLOAD_TOO_LARGE",
    415: "UNSUPPORTED_MEDIA_TYPE",
    422: "VALIDATION_FAILED",
    429: "RATE_LIMITED",
}


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def _app_error(_: Request, exc: AppError) -> JSONResponse:
        if exc.status_code >= 500:
            log.warning("app error %s: %s", exc.code, exc.message)
            capture_message(f"{exc.code}: {exc.message}", level="warning", error_code=exc.code)
        return error_response(
            exc.status_code, exc.code, exc.message, exc.details, exc.retryable, headers=exc.headers
        )

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError) -> JSONResponse:
        details = []
        for err in exc.errors():
            loc = [str(p) for p in err.get("loc", ()) if p not in ("body", "query", "path")]
            details.append({"field": ".".join(loc) or "body", "issue": err.get("msg", "invalid")})
        return error_response(422, "VALIDATION_FAILED", "Some fields are invalid.", details)

    @app.exception_handler(StarletteHTTPException)
    async def _http(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        code = _HTTP_CODES.get(exc.status_code, "HTTP_ERROR")
        message = exc.detail if isinstance(exc.detail, str) else "Request failed."
        return error_response(exc.status_code, code, message, headers=getattr(exc, "headers", None))

    @app.exception_handler(Exception)
    async def _unhandled(_: Request, exc: Exception) -> JSONResponse:
        log.exception("unhandled error", exc_info=exc)
        capture_exception(exc)
        return error_response(
            500, "INTERNAL_ERROR", "Something went wrong on our side. Try again.", retryable=True
        )
