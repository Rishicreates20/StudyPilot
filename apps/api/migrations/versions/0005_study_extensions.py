"""Playlists, syllabus mapping and study groups (blueprint v1.1 P2/P3).

Revision ID: 0005_study_extensions
Revises: 0004_engagement
Create Date: 2026-12-06
"""

from migrations.sqlfile import run_sql_file

revision = "0005_study_extensions"
down_revision = "0004_engagement"
branch_labels = None
depends_on = None


def upgrade() -> None:
    run_sql_file("0005_study_extensions.sql")


def downgrade() -> None:
    raise NotImplementedError("Forward-fix only; write a new migration instead.")
