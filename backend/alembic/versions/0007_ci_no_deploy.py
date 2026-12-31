"""resultado do ci no deploy

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-24 00:10:00.000000
"""

import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None

STATUSES = ("passed", "failed", "running", "missing", "unknown")


def upgrade() -> None:
    with op.batch_alter_table("deployments", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column(
                "ci_status",
                sa.Enum(
                    *STATUSES,
                    name="ci_status",
                    native_enum=False,
                    create_constraint=True,
                    length=20,
                ),
                nullable=True,
            )
        )


def downgrade() -> None:
    with op.batch_alter_table("deployments", schema=None) as batch_op:
        batch_op.drop_constraint(op.f("ck_deployments_ci_status"), type_="check")
        batch_op.drop_column("ci_status")
