"""Create named shopping collections and saved product snapshots."""

from alembic import op
import sqlalchemy as sa


revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "product_collections",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("name_key", sa.String(256), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("user_id", "name_key", name="uq_product_collections_user_name"),
    )
    op.create_table(
        "collection_products",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("collection_id", sa.Uuid(), sa.ForeignKey("product_collections.id", ondelete="CASCADE"), nullable=False),
        sa.Column("product_url", sa.String(512), nullable=False),
        sa.Column("name", sa.String(180), nullable=False),
        sa.Column("retailer", sa.String(120), nullable=False),
        sa.Column("image_url", sa.String(2048), nullable=False),
        sa.Column("price_paise", sa.Integer(), nullable=False),
        sa.Column("price_from", sa.Boolean(), nullable=False),
        sa.Column("pre_order", sa.Boolean(), nullable=False),
        sa.Column("fit_note", sa.String(240), nullable=False),
        sa.Column("saved_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("collection_id", "product_url", name="uq_collection_products_collection_url"),
        sa.CheckConstraint("price_paise > 0", name="ck_collection_products_positive_price"),
    )


def downgrade() -> None:
    op.drop_table("collection_products")
    op.drop_table("product_collections")
