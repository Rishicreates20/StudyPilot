"""Test configuration.

Unit tests need nothing external. Integration and security tests need PostgreSQL 15+ with pgvector; set
TEST_DATABASE_URL (default: postgresql+asyncpg://postgres:postgres@localhost:5432/studypilot_test). The database
is dropped and recreated from migrations/sql at the start of the run. They are skipped if it is unreachable.
"""

from __future__ import annotations

import os
import time
import uuid
from pathlib import Path

import pytest

TEST_DB = os.environ.get("TEST_DATABASE_URL", "postgresql+asyncpg://postgres:postgres@localhost:5432/studypilot_test")
HISTORY_DB = TEST_DB + "_history"  # question history lives in a separate database
SUPABASE_URL = "https://test-project.supabase.co"
JWT_SECRET = "test-jwt-secret-with-at-least-32-characters!"

os.environ.update({
    "ENVIRONMENT": "test",
    "DATABASE_URL": TEST_DB,
    "HISTORY_DATABASE_URL": HISTORY_DB,
    "SUPABASE_URL": SUPABASE_URL,
    "SUPABASE_JWT_SECRET": JWT_SECRET,
    "SUPABASE_SERVICE_ROLE_KEY": "",
    "AI_PROVIDER": "fake",
    "AI_FALLBACK_PROVIDER": "",
    "AI_EMBEDDING_PROVIDER": "fake",
    "STORAGE_BACKEND": "memory",
    "REDIS_URL": "",
    "DB_ENFORCE_RLS": "true",
    "YOUTUBE_API_KEY": "",
    "TAVILY_API_KEY": "",
    "RATE_LIMIT_AI_PER_MINUTE": "1000",
    "RATE_LIMIT_DEFAULT_PER_MINUTE": "10000",
    "RATE_LIMIT_UPLOAD_PER_MINUTE": "1000",
    "AI_DAILY_LIMIT_PER_USER": "1000",
    "SENTRY_DSN": "",
    "LOG_LEVEL": "WARNING",
    "PRACTICE_ENABLED": "true",
})

MIGRATIONS = Path(__file__).resolve().parent.parent / "migrations" / "sql"


def make_token(user_id: uuid.UUID, email: str | None = None, *, exp_in: int = 3600, aud: str = "authenticated",
               secret: str = JWT_SECRET, role: str = "authenticated", app_metadata: dict | None = None) -> str:
    import jwt

    now = int(time.time())
    claims = {"sub": str(user_id), "email": email or f"{user_id.hex[:8]}@example.com", "aud": aud,
              "role": role, "iss": f"{SUPABASE_URL}/auth/v1", "iat": now, "exp": now + exp_in}
    if app_metadata is not None:
        claims["app_metadata"] = app_metadata
    return jwt.encode(claims, secret, algorithm="HS256")


async def _prepare_database() -> bool:
    import asyncpg

    dsn = TEST_DB.replace("postgresql+asyncpg://", "postgresql://")
    base, _, dbname = dsn.rpartition("/")
    try:
        admin = await asyncpg.connect(f"{base}/postgres", timeout=3)
    except (OSError, asyncpg.PostgresError):
        return False
    try:
        await admin.execute(f'drop database if exists "{dbname}" with (force)')
        await admin.execute(f'create database "{dbname}"')
        await admin.execute(f'drop database if exists "{dbname}_history" with (force)')
        await admin.execute(f'create database "{dbname}_history"')  # left empty: the app creates its table
    finally:
        await admin.close()
    conn = await asyncpg.connect(dsn)
    try:
        for f in sorted(MIGRATIONS.glob("*.sql")):
            await conn.execute(f.read_text(encoding="utf-8"))
    finally:
        await conn.close()
    return True


@pytest.fixture(scope="session")
async def database() -> str:
    if not await _prepare_database():
        pytest.skip("PostgreSQL with pgvector not reachable at TEST_DATABASE_URL")
    yield TEST_DB
    from app.core.database import dispose_engine

    await dispose_engine()


@pytest.fixture(scope="session")
async def app(database: str):  # type: ignore[no-untyped-def]
    from app.main import create_app

    return create_app()


class User:
    def __init__(self, client, uid: uuid.UUID) -> None:  # type: ignore[no-untyped-def]
        self.id = uid
        self.client = client
        self.headers = {"Authorization": f"Bearer {make_token(uid)}"}

    def as_moderator(self) -> User:
        self.headers = {"Authorization": f"Bearer {make_token(self.id, app_metadata={'studypilot_role': 'moderator'})}"}
        return self

    async def get(self, url: str, **kw):  # type: ignore[no-untyped-def]
        return await self.client.get(url, headers={**self.headers, **kw.pop("headers", {})}, **kw)

    async def post(self, url: str, **kw):  # type: ignore[no-untyped-def]
        return await self.client.post(url, headers={**self.headers, **kw.pop("headers", {})}, **kw)

    async def patch(self, url: str, **kw):  # type: ignore[no-untyped-def]
        return await self.client.patch(url, headers={**self.headers, **kw.pop("headers", {})}, **kw)

    async def put(self, url: str, **kw):  # type: ignore[no-untyped-def]
        return await self.client.put(url, headers={**self.headers, **kw.pop("headers", {})}, **kw)

    async def delete(self, url: str, **kw):  # type: ignore[no-untyped-def]
        return await self.client.delete(url, headers={**self.headers, **kw.pop("headers", {})}, **kw)


@pytest.fixture
async def client(app):  # type: ignore[no-untyped-def]
    import httpx

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
        yield c


@pytest.fixture
def make_user(client):  # type: ignore[no-untyped-def]
    def _make() -> User:
        return User(client, uuid.uuid4())

    return _make


async def drain_jobs(max_jobs: int = 20) -> list[str]:
    from app.workers.task_runner import run_once

    out = []
    for _ in range(max_jobs):
        r = await run_once("test-worker")
        if r is None:
            break
        out.append(r)
    return out
