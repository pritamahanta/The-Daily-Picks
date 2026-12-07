"""Store pending and confirmed refunds for purchases."""

from alembic import op
import sqlalchemy as sa


revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "refunds",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("purchase_id", sa.Uuid(), nullable=False),
        sa.Column("amount_minor", sa.BigInteger(), nullable=False),
        sa.Column("status", sa.String(16), server_default="pending", nullable=False),
        sa.Column("refund_reference", sa.String(120)),
        sa.Column("requested_on", sa.Date()),
        sa.Column("refunded_on", sa.Date()),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["purchase_id"], ["purchases.id"], ondelete="CASCADE"),
        sa.CheckConstraint("amount_minor > 0", name="ck_refunds_amount_positive"),
        sa.CheckConstraint(
            "status IN ('pending', 'confirmed', 'cancelled')", name="ck_refunds_status"
        ),
        sa.CheckConstraint(
            "(status = 'confirmed') = (refunded_on IS NOT NULL)",
            name="ck_refunds_confirmation_date",
        ),
        sa.CheckConstraint("refunded_on >= requested_on", name="ck_refunds_date_order"),
    )
    op.create_index("ix_refunds_purchase_id", "refunds", ["purchase_id"])


def downgrade() -> None:
    op.drop_index("ix_refunds_purchase_id", table_name="refunds")
    op.drop_table("refunds")
