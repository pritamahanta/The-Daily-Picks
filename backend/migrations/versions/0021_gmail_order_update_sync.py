"""Store the opt-in for automatic Gmail order updates."""

from alembic import op
import sqlalchemy as sa


revision = "0021"
down_revision = "0020"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("gmail_connections", sa.Column("order_update_sync_token", sa.Uuid(), nullable=True))


def downgrade() -> None:
    op.drop_column("gmail_connections", "order_update_sync_token")
