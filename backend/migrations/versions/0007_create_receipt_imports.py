"""Store forwarded receipt emails and their import status."""

from alembic import op
import sqlalchemy as sa


revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "receipt_imports",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("provider_message_id", sa.String(255), nullable=False),
        sa.Column("sender_email", sa.String(254), nullable=False),
        sa.Column("subject", sa.String(512), server_default="", nullable=False),
        sa.Column("body_text", sa.Text(), nullable=False),
        sa.Column("status", sa.String(16), server_default="received", nullable=False),
        sa.Column(
            "received_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.UniqueConstraint(
            "user_id", "provider_message_id", name="uq_receipt_imports_user_message"
        ),
        sa.CheckConstraint(
            "status IN ('received', 'needs_review', 'imported')",
            name="ck_receipt_imports_status",
        ),
    )


def downgrade() -> None:
    op.drop_table("receipt_imports")
