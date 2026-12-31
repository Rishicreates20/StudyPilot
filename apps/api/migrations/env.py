"""Alembic environment. Migrations are plain, version-controlled SQL files in migrations/sql/ executed by
thin revision scripts, so the same SQL can be reviewed, applied by Alembic, or pasted into Supabase."""

from __future__ import annotations

import asyncio
from logging.config import fileConfig

from alembic import context
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name)


def run_migrations_offline() -> None:
    context.configure(url=get_settings().database_url, literal_binds=True, target_metadata=None)
    with context.begin_transaction():
        context.run_migrations()


VERSION_NUM_LENGTH = 64


def _widen_version_table(connection) -> None:  # type: ignore[no-untyped-def]
    """Alembic makes alembic_version.version_num varchar(32), but revision ids here are descriptive and can be
    longer (0011_early_access_optional_college is 34). Create the table, or widen it, before Alembic writes to it.
    Safe to run every time: widening a varchar keeps its values."""
    connection.exec_driver_sql(
        f"create table if not exists alembic_version (version_num varchar({VERSION_NUM_LENGTH}) not null, "
        "constraint alembic_version_pkc primary key (version_num))"
    )
    connection.exec_driver_sql(
        f"alter table alembic_version alter column version_num type varchar({VERSION_NUM_LENGTH})"
    )
    connection.commit()


def _do_run(connection) -> None:  # type: ignore[no-untyped-def]
    _widen_version_table(connection)
    context.configure(connection=connection, target_metadata=None, transaction_per_migration=True)
    with context.begin_transaction():
        context.run_migrations()


async def run_migrations_online() -> None:
    settings = get_settings()
    connect_args: dict = {"statement_cache_size": 0, "prepared_statement_cache_size": 0}
    if settings.db_tls:
        connect_args["ssl"] = "require"
    engine = create_async_engine(settings.database_url, poolclass=NullPool, connect_args=connect_args)
    async with engine.connect() as connection:
        await connection.run_sync(_do_run)
    await engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    asyncio.run(run_migrations_online())
