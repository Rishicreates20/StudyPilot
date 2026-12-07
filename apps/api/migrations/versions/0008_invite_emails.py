"""Invite emails: record when each invited address was emailed.

Revision ID: 0008_invite_emails
Revises: 0007_today_plan
Create Date: 2026-12-07
"""

from migrations.sqlfile import run_sql_file

revision = "0008_invite_emails"
down_revision = "0007_today_plan"
branch_labels = None
depends_on = None


def upgrade() -> None:
    run_sql_file("0008_invite_emails.sql")


def downgrade() -> None:
    raise NotImplementedError("Forward-fix only; write a new migration instead.")
