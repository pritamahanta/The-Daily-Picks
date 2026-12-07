"""Give each account a stable receipt forwarding address."""

from alembic import op
import sqlalchemy as sa


revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "receipt_forwarding_addresses",
        sa.Column("user_id", sa.Uuid(), primary_key=True),
        sa.Column("address_key", sa.String(32), nullable=False, unique=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
    )


def downgrade() -> None:
    op.drop_table("receipt_forwarding_addresses")
