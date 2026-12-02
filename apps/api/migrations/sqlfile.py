"""Helper used by revision scripts to execute a multi-statement SQL file through asyncpg."""

from __future__ import annotations

from pathlib import Path

from alembic import op
from sqlalchemy.util import await_only

SQL_DIR = Path(__file__).parent / "sql"


def run_sql_file(name: str) -> None:
    sql = (SQL_DIR / name).read_text(encoding="utf-8")
    raw = op.get_bind().connection.driver_connection  # asyncpg.Connection
    await_only(raw.execute(sql))  # simple-query protocol: allows multiple statements and DO blocks
