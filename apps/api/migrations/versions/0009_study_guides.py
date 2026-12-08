"""Interactive study notes (study guides) for uploaded documents.

Revision ID: 0009_study_guides
Revises: 0008_invite_emails
Create Date: 2026-12-08
"""

from migrations.sqlfile import run_sql_file

revision = "0009_study_guides"
down_revision = "0008_invite_emails"
branch_labels = None
depends_on = None


def upgrade() -> None:
    run_sql_file("0009_study_guides.sql")


def downgrade() -> None:
    raise NotImplementedError("Forward-fix only; write a new migration instead.")
