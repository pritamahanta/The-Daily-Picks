"""Allow receipts to be archived and restored."""

from alembic import op


revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None

constraint_name = "ck_receipt_imports_status"


def upgrade() -> None:
    op.drop_constraint(constraint_name, "receipt_imports", type_="check")
    op.create_check_constraint(
        constraint_name,
        "receipt_imports",
        "status IN ('received', 'needs_review', 'imported', 'archived')",
    )


def downgrade() -> None:
    op.execute(
        "UPDATE receipt_imports "
        "SET status = CASE WHEN draft_data IS NULL THEN 'received' ELSE 'needs_review' END "
        "WHERE status = 'archived'"
    )
    op.drop_constraint(constraint_name, "receipt_imports", type_="check")
    op.create_check_constraint(
        constraint_name,
        "receipt_imports",
        "status IN ('received', 'needs_review', 'imported')",
    )
