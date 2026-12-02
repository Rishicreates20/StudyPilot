"""Blueprint v1.1: source registry, learning resources, saves, playback progress, notes, feedback.

Revision ID: 0002_resources
Revises: 0001_init
Create Date: 2026-12-02
"""

from migrations.sqlfile import run_sql_file

revision = "0002_resources"
down_revision = "0001_init"
branch_labels = None
depends_on = None


def upgrade() -> None:
    run_sql_file("0002_resources.sql")


def downgrade() -> None:
    raise NotImplementedError("Forward-fix only; write a new migration instead.")
