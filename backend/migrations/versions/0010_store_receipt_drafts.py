"""Store extracted receipt details before review."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("receipt_imports", sa.Column("draft_data", postgresql.JSONB()))


def downgrade() -> None:
    op.drop_column("receipt_imports", "draft_data")
