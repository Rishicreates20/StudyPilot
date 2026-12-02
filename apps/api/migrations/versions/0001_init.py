"""Initial StudyPilot schema, RLS policies and grants.

Revision ID: 0001_init
Revises:
Create Date: 2026-12-02
"""

from migrations.sqlfile import run_sql_file

revision = "0001_init"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    run_sql_file("0001_init.sql")


def downgrade() -> None:
    raise NotImplementedError("Forward-fix only; write a new migration instead.")
