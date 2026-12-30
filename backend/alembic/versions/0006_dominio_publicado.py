"""dominio publicado

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-23 23:30:00.000000
"""

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("app_environments", schema=None) as batch_op:
        batch_op.add_column(sa.Column("published_domain", sa.String(length=253), nullable=True))
        batch_op.add_column(sa.Column("domain_error", sa.String(length=500), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("app_environments", schema=None) as batch_op:
        batch_op.drop_column("domain_error")
        batch_op.drop_column("published_domain")
