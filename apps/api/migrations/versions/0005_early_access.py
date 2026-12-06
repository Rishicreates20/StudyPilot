"""Early access: the pre-launch interest form (consent, attribution, referrals) and invite gating.

Revision ID: 0005_early_access
Revises: 0004_engagement
Create Date: 2026-12-06
"""

from migrations.sqlfile import run_sql_file

revision = "0005_early_access"
down_revision = "0004_engagement"
branch_labels = None
depends_on = None


def upgrade() -> None:
    run_sql_file("0005_early_access.sql")


def downgrade() -> None:
    raise NotImplementedError("Forward-fix only; write a new migration instead.")
