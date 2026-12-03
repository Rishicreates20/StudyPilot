"""Engagement: review cards from missed quiz questions, reminder delivery log, shareable progress cards.

Revision ID: 0004_engagement
Revises: 0003_usage_counters
Create Date: 2026-12-03
"""

from migrations.sqlfile import run_sql_file

revision = "0004_engagement"
down_revision = "0003_usage_counters"
branch_labels = None
depends_on = None


def upgrade() -> None:
    run_sql_file("0004_engagement.sql")


def downgrade() -> None:
    raise NotImplementedError("Forward-fix only; write a new migration instead.")
