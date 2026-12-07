"""Today's lessons: a per-day lesson plan the learner can add to.

Revision ID: 0007_today_plan
Revises: 0006_study_extensions
Create Date: 2026-12-07
"""

from migrations.sqlfile import run_sql_file

revision = "0007_today_plan"
down_revision = "0006_study_extensions"
branch_labels = None
depends_on = None


def upgrade() -> None:
    run_sql_file("0007_today_plan.sql")


def downgrade() -> None:
    raise NotImplementedError("Forward-fix only; write a new migration instead.")
