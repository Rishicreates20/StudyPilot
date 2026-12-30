"""Supabase JWT verification, the current-user dependency and rate limiting.

Supports both Supabase signing modes:
  * asymmetric JWT signing keys (ES256/RS256/EdDSA) verified against {SUPABASE_URL}/auth/v1/.well-known/jwks.json
  * legacy shared-secret HS256 tokens verified with SUPABASE_JWT_SECRET

Identity always comes from the verified `sub` claim. Request bodies never carry a user id (input schemas use
extra="forbid", so a smuggled `user_id` field is rejected with 422).
"""

from __future__ import annotations

import asyncio
import logging
import time
import uuid
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass

import httpx
import jwt
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.database import user_session
from app.core.errors import AuthError, ForbiddenError, NotFoundError, RateLimited
from app.core.observability import set_user
from app.core.redis import get_rate_limiter

log = logging.getLogger("studypilot.security")
_bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True, slots=True)
class CurrentUser:
    id: uuid.UUID
    email: str | None
    role: str
    # From Supabase `app_metadata.studypilot_role`, which only the service role can set (users can't edit it).
    is_moderator: bool = False


class JWKSCache:
    def __init__(self) -> None:
        self._keys: dict[str, jwt.PyJWK] = {}
        self._fetched_at = 0.0
        self._lock = asyncio.Lock()

    async def get_key(self, kid: str | None, settings: Settings) -> jwt.PyJWK:
        fresh = time.monotonic() - self._fetched_at < settings.supabase_jwks_cache_seconds
        if not fresh or (kid and kid not in self._keys):
            async with self._lock:
                if time.monotonic() - self._fetched_at > 30 or not self._keys:
                    await self._refresh(settings)
        if kid and kid in self._keys:
            return self._keys[kid]
        if not kid and len(self._keys) == 1:
            return next(iter(self._keys.values()))
        raise AuthError("Your session key is not recognised. Sign in again.", code="INVALID_TOKEN")

    async def _refresh(self, settings: Settings) -> None:
        if not settings.supabase_url:
            raise AuthError("Authentication is not configured.", code="AUTH_NOT_CONFIGURED", status_code=503)
        url = settings.supabase_url.rstrip("/") + "/auth/v1/.well-known/jwks.json"
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.get(url)
                resp.raise_for_status()
                data = resp.json()
        except (httpx.HTTPError, ValueError) as exc:
            log.warning("JWKS fetch failed: %s", exc)
            raise AuthError(
                "We couldn't verify your session right now.", code="AUTH_UNAVAILABLE", status_code=503,
                retryable=True,
            ) from exc
        keys = {}
        for raw in data.get("keys", []):
            try:
                keys[raw.get("kid", "")] = jwt.PyJWK(raw)
            except jwt.PyJWTError:
                continue
        self._keys = keys
        self._fetched_at = time.monotonic()


_jwks = JWKSCache()


async def verify_token(token: str, settings: Settings | None = None) -> CurrentUser:
    settings = settings or get_settings()
    try:
        header = jwt.get_unverified_header(token)
    except jwt.PyJWTError as exc:
        raise AuthError("Your session token is malformed.", code="INVALID_TOKEN") from exc

    alg = header.get("alg", "")
    issuer = settings.supabase_url.rstrip("/") + "/auth/v1" if settings.supabase_url else None
    options = {"require": ["exp", "sub"], "verify_iss": issuer is not None}
    try:
        if alg == "HS256":
            secret = settings.supabase_jwt_secret.get_secret_value()
            if not secret:
                raise AuthError("Your session token type is not accepted.", code="INVALID_TOKEN")
            claims = jwt.decode(
                token, secret, algorithms=["HS256"], audience=settings.supabase_jwt_audience,
                issuer=issuer, options=options, leeway=10,
            )
        elif alg in ("RS256", "ES256", "EdDSA"):
            key = await _jwks.get_key(header.get("kid"), settings)
            claims = jwt.decode(
                token, key, algorithms=[alg], audience=settings.supabase_jwt_audience,
                issuer=issuer, options=options, leeway=10,
            )
        else:
            raise AuthError("Your session token type is not accepted.", code="INVALID_TOKEN")
    except jwt.ExpiredSignatureError as exc:
        raise AuthError("Your session has expired. Sign in again.", code="TOKEN_EXPIRED") from exc
    except jwt.PyJWTError as exc:
        raise AuthError("Your session token is invalid.", code="INVALID_TOKEN") from exc

    if claims.get("role") not in ("authenticated", None):
        raise AuthError("This token cannot be used to sign in.", code="INVALID_TOKEN")
    try:
        uid = uuid.UUID(str(claims["sub"]))
    except ValueError as exc:
        raise AuthError("Your session token is invalid.", code="INVALID_TOKEN") from exc
    app_meta = claims.get("app_metadata") if isinstance(claims.get("app_metadata"), dict) else {}
    return CurrentUser(id=uid, email=claims.get("email"), role="authenticated",
                       is_moderator=app_meta.get("studypilot_role") in ("moderator", "admin"))


_provisioned: dict[uuid.UUID, float] = {}


async def get_current_user(
    request: Request, creds: HTTPAuthorizationCredentials | None = Depends(_bearer)
) -> CurrentUser:
    if creds is None or creds.scheme.lower() != "bearer" or not creds.credentials:
        raise AuthError("Sign in to continue.", code="UNAUTHENTICATED", headers={"WWW-Authenticate": "Bearer"})
    user = await verify_token(creds.credentials)
    request.state.user_id = user.id
    set_user(str(user.id))
    settings = get_settings()
    await _rate_limit(user.id, "default", settings.rate_limit_default_per_minute)
    if settings.invite_only:
        await _require_invite(user)
    return user


async def _require_invite(user: CurrentUser) -> None:
    """Pre-launch: only invited early-access addresses (and FOUNDER_EMAILS) may use the app."""
    from app.modules.early_access.service import is_invited

    if user.is_moderator or await is_invited(user.email):
        return
    raise ForbiddenError(
        "StudyPilot is invite-only during early access. You're not invited yet, or you signed in with a "
        "different email from the one on the list.",
        code="INVITE_REQUIRED",
    )


async def ensure_profile(user: CurrentUser) -> None:
    if user.id not in _provisioned:
        # First request from this identity: make sure a profile row exists. Committed in its own transaction so
        # that side-channel writes (AI usage logs etc.) referencing the profile never wait on this request.
        async with user_session(user.id) as session:
            await session.execute(
                text(
                    "insert into public.profiles (id, email) values (:id, :email) "
                    "on conflict (id) do nothing"
                ),
                {"id": user.id, "email": user.email},
            )
        if len(_provisioned) > 50_000:
            _provisioned.clear()
        _provisioned[user.id] = time.time()


async def get_db(user: CurrentUser = Depends(get_current_user)) -> AsyncIterator[AsyncSession]:
    """A per-request transaction scoped to the authenticated user (RLS-enforced when enabled)."""
    await ensure_profile(user)
    async with user_session(user.id) as session:
        yield session


async def _rate_limit(user_id: uuid.UUID, bucket: str, limit: int) -> None:
    limiter = get_rate_limiter()
    allowed, retry_after = await limiter.hit(f"rl:{bucket}:{user_id}", limit, 60)
    if not allowed:
        raise RateLimited(headers={"Retry-After": str(retry_after)})


def rate_limit(bucket: str, per_minute: Callable[[Settings], int]) -> Callable:
    """Dependency factory for stricter per-bucket limits (AI generation, uploads, ...)."""

    async def _dep(user: CurrentUser = Depends(get_current_user)) -> None:
        await _rate_limit(user.id, bucket, per_minute(get_settings()))

    return _dep


async def ai_rate_limit(user: CurrentUser = Depends(get_current_user)) -> None:
    """AI generation: per-minute, per-day and app-wide limits, counted in Postgres (see app.core.quotas)."""
    from app.core import quotas

    await quotas.check_ai(user.id)


async def tutor_rate_limit(user: CurrentUser = Depends(get_current_user)) -> None:
    """The live tutor chat: its own per-minute and per-day limits, plus the app-wide cap."""
    from app.core import quotas

    await quotas.check_tutor(user.id)


upload_rate_limit = rate_limit("upload", lambda s: s.rate_limit_upload_per_minute)


async def require_moderator(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
    """Moderation endpoints. Non-moderators get 404 so the admin surface isn't advertised."""
    if not user.is_moderator:
        raise NotFoundError()
    await ensure_profile(user)  # audit rows reference the moderator's profile
    return user
