"""Create purchases and their line items."""

from alembic import op
import sqlalchemy as sa


revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "purchases",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("store_name", sa.String(120), nullable=False),
        sa.Column("order_number", sa.String(120)),
        sa.Column("purchased_on", sa.Date(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("total_minor", sa.BigInteger(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True),
            server_default=sa.func.now(), nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.CheckConstraint("total_minor >= 0", name="ck_purchases_total_nonnegative"),
        sa.CheckConstraint("currency ~ '^[A-Z]{3}$'", name="ck_purchases_currency_format"),
    )
    op.create_index("ix_purchases_user_purchased_on", "purchases", ["user_id", "purchased_on"])
    op.create_table(
        "purchase_items",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("purchase_id", sa.Uuid(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("variant", sa.String(160)),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("unit_price_minor", sa.BigInteger()),
        sa.ForeignKeyConstraint(["purchase_id"], ["purchases.id"], ondelete="CASCADE"),
        sa.UniqueConstraint("purchase_id", "position", name="uq_purchase_items_position"),
        sa.CheckConstraint("position > 0", name="ck_purchase_items_position_positive"),
        sa.CheckConstraint("quantity > 0", name="ck_purchase_items_quantity_positive"),
        sa.CheckConstraint(
            "unit_price_minor >= 0", name="ck_purchase_items_price_nonnegative"
        ),
    )


def downgrade() -> None:
    op.drop_table("purchase_items")
    op.drop_index("ix_purchases_user_purchased_on", table_name="purchases")
    op.drop_table("purchases")
