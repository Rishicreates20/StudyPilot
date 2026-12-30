"""Coding practice submissions.

Revision ID: 0012_practice_attempts
Revises: 0011_early_access_optional_college
Create Date: 2026-12-30
"""

from migrations.sqlfile import run_sql_file

revision = "0012_practice_attempts"
down_revision = "0011_early_access_optional_college"
branch_labels = None
depends_on = None


def upgrade() -> None:
    run_sql_file("0012_practice_attempts.sql")


def downgrade() -> None:
    raise NotImplementedError("Forward-fix only; write a new migration instead.")
