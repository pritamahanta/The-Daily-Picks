"""Store opt-in for background Gmail receipt sync."""

from alembic import op
import sqlalchemy as sa


revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("gmail_connections", sa.Column("receipt_sync_token", sa.Uuid(), nullable=True))


def downgrade() -> None:
    op.drop_column("gmail_connections", "receipt_sync_token")
