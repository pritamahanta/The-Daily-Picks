"""Store optional shopping preferences per account."""

from alembic import op
import sqlalchemy as sa


revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "shopping_preferences",
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("budget_paise", sa.Integer(), nullable=True),
        sa.Column("fits", sa.JSON(), nullable=False),
        sa.Column("colors", sa.JSON(), nullable=False),
        sa.Column("styles", sa.JSON(), nullable=False),
        sa.CheckConstraint("budget_paise > 0", name="ck_shopping_preferences_positive_budget"),
    )


def downgrade() -> None:
    op.drop_table("shopping_preferences")
