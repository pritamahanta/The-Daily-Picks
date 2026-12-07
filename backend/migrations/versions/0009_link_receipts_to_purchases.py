"""Keep the source receipt linked to its imported purchase."""

from alembic import op
import sqlalchemy as sa


revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("receipt_imports", sa.Column("purchase_id", sa.Uuid()))
    op.create_foreign_key(
        "fk_receipt_imports_purchase",
        "receipt_imports",
        "purchases",
        ["purchase_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index("ix_receipt_imports_purchase_id", "receipt_imports", ["purchase_id"])


def downgrade() -> None:
    op.drop_index("ix_receipt_imports_purchase_id", table_name="receipt_imports")
    op.drop_constraint("fk_receipt_imports_purchase", "receipt_imports", type_="foreignkey")
    op.drop_column("receipt_imports", "purchase_id")
