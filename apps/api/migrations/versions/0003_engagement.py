"""Engagement: review cards from missed quiz questions, reminder delivery log, shareable progress cards.

Revision ID: 0003_engagement
Revises: 0002_resources
Create Date: 2026-12-03
"""

from migrations.sqlfile import run_sql_file

revision = "0003_engagement"
down_revision = "0002_resources"
branch_labels = None
depends_on = None


def upgrade() -> None:
    run_sql_file("0003_engagement.sql")


def downgrade() -> None:
    raise NotImplementedError("Forward-fix only; write a new migration instead.")
