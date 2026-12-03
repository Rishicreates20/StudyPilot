"""Durable per-learner usage counters for AI and video-search limits.

Revision ID: 0003_usage_counters
Revises: 0002_resources
Create Date: 2026-12-03
"""

from migrations.sqlfile import run_sql_file

revision = "0003_usage_counters"
down_revision = "0002_resources"
branch_labels = None
depends_on = None


def upgrade() -> None:
    run_sql_file("0003_usage_counters.sql")


def downgrade() -> None:
    raise NotImplementedError("Forward-fix only; write a new migration instead.")
