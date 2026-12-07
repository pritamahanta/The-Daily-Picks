"""Store shipments for purchases."""

from alembic import op
import sqlalchemy as sa


revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "shipments",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("purchase_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(16), server_default="pending", nullable=False),
        sa.Column("carrier", sa.String(120)),
        sa.Column("tracking_number", sa.String(120)),
        sa.Column("tracking_url", sa.String(2048)),
        sa.Column("shipped_on", sa.Date()),
        sa.Column("delivered_on", sa.Date()),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["purchase_id"], ["purchases.id"], ondelete="CASCADE"),
        sa.CheckConstraint(
            "status IN ('pending', 'shipped', 'delivered')", name="ck_shipments_status"
        ),
        sa.CheckConstraint("delivered_on >= shipped_on", name="ck_shipments_date_order"),
    )
    op.create_index("ix_shipments_purchase_id", "shipments", ["purchase_id"])


def downgrade() -> None:
    op.drop_index("ix_shipments_purchase_id", table_name="shipments")
    op.drop_table("shipments")
