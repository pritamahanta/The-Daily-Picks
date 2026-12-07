"""Store the last background Gmail receipt sync outcome."""

from alembic import op
import sqlalchemy as sa


revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("gmail_connections", sa.Column("last_receipt_sync_at", sa.DateTime(timezone=True)))
    op.add_column("gmail_connections", sa.Column("last_receipt_sync_succeeded", sa.Boolean()))


def downgrade() -> None:
    op.drop_column("gmail_connections", "last_receipt_sync_succeeded")
    op.drop_column("gmail_connections", "last_receipt_sync_at")
