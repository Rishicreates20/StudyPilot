"""The topic a source (document) belongs to.

Revision ID: 0010_document_topic
Revises: 0009_study_guides
Create Date: 2026-12-22
"""

from migrations.sqlfile import run_sql_file

revision = "0010_document_topic"
down_revision = "0009_study_guides"
branch_labels = None
depends_on = None


def upgrade() -> None:
    run_sql_file("0010_document_topic.sql")


def downgrade() -> None:
    raise NotImplementedError("Forward-fix only; write a new migration instead.")
