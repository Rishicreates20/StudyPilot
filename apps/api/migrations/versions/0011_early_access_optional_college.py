"""College and graduation year are optional on the early-access form.

Revision ID: 0011_early_access_optional_college
Revises: 0010_document_topic
Create Date: 2026-12-29
"""

from migrations.sqlfile import run_sql_file

revision = "0011_early_access_optional_college"
down_revision = "0010_document_topic"
branch_labels = None
depends_on = None


def upgrade() -> None:
    run_sql_file("0011_early_access_optional_college.sql")


def downgrade() -> None:
    raise NotImplementedError("Forward-fix only; write a new migration instead.")
