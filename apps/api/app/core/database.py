"""Async SQLAlchemy engine and session management.

Transaction-pooler safe: when DB_USE_TRANSACTION_POOLER=true or the port is 6543 (Supabase transaction pooler)
we use NullPool and disable asyncpg's prepared-statement cache, and every per-user setting is applied with
SET LOCAL semantics (set_config(..., true)) so nothing leaks across pooled connections.
"""

from __future__ import annotations

import json
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings

_engine: AsyncEngine | None = None
_sessionmaker: async_sessionmaker[AsyncSession] | None = None


def get_engine() -> AsyncEngine:
    global _engine, _sessionmaker
    if _engine is None:
        settings = get_settings()
        kwargs: dict = {"pool_pre_ping": True}
        connect_args: dict = {"server_settings": {"application_name": "studypilot-api"}}
        if settings.db_tls:
            connect_args["ssl"] = "require"
        if settings.db_pooled:
            kwargs["poolclass"] = NullPool
            connect_args["statement_cache_size"] = 0
            connect_args["prepared_statement_cache_size"] = 0
            # Unique names so a statement prepared on one pooled backend never collides on another.
            connect_args["prepared_statement_name_func"] = lambda: f"__sp_{uuid.uuid4().hex}__"
        else:
            kwargs["pool_size"] = settings.db_pool_size
            kwargs["max_overflow"] = settings.db_max_overflow
        _engine = create_async_engine(
            settings.database_url,
            connect_args=connect_args,
            json_serializer=lambda v: json.dumps(v, ensure_ascii=False),
            **kwargs,
        )
        _sessionmaker = async_sessionmaker(_engine, expire_on_commit=False, autoflush=False)
    return _engine


def get_sessionmaker() -> async_sessionmaker[AsyncSession]:
    get_engine()
    assert _sessionmaker is not None
    return _sessionmaker


async def dispose_engine() -> None:
    global _engine, _sessionmaker
    if _engine is not None:
        await _engine.dispose()
    _engine, _sessionmaker = None, None


async def apply_rls_context(session: AsyncSession, user_id: uuid.UUID) -> None:
    """Make Postgres RLS evaluate as this user for the rest of the current transaction.

    Mirrors what PostgREST does for Supabase: `auth.uid()` reads request.jwt.claim.sub / request.jwt.claims.
    """
    claims = json.dumps({"sub": str(user_id), "role": "authenticated"})
    await session.execute(
        text(
            "select set_config('request.jwt.claims', :claims, true), "
            "set_config('request.jwt.claim.sub', :sub, true), "
            "set_config('role', 'authenticated', true)"
        ),
        {"claims": claims, "sub": str(user_id)},
    )


@asynccontextmanager
async def user_session(user_id: uuid.UUID) -> AsyncIterator[AsyncSession]:
    """A transaction scoped to one user. Commits on success, rolls back on error."""
    async with get_sessionmaker()() as session, session.begin():
        if get_settings().db_enforce_rls:
            await apply_rls_context(session, user_id)
        yield session


@asynccontextmanager
async def service_session() -> AsyncIterator[AsyncSession]:
    """A privileged transaction (bypasses RLS). Callers must still scope every query by user_id."""
    async with get_sessionmaker()() as session, session.begin():
        yield session


@asynccontextmanager
async def elevated(session: AsyncSession) -> AsyncIterator[AsyncSession]:
    """Temporarily leave the RLS role inside a user transaction to touch server-only tables (e.g. quiz answer
    keys) atomically with the user's writes. Callers must scope every statement by the user's id."""
    if not get_settings().db_enforce_rls:
        yield session
        return
    role, sub = (await session.execute(text(
        "select current_user, current_setting('request.jwt.claim.sub', true)"))).one()
    if role != "authenticated":  # already privileged (service session): nothing to switch
        yield session
        return
    await session.execute(text("set local role none"))
    yield session
    # Only reached on success; on error the transaction is rolled back, which discards SET LOCAL anyway.
    await session.execute(text("select set_config('role', 'authenticated', true)"))
    if sub:
        await session.execute(text("select set_config('request.jwt.claim.sub', :s, true)"), {"s": sub})
