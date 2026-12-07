"""Track Gmail provenance on receipt drafts and purchases."""

from alembic import op
import sqlalchemy as sa


revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for table in ("receipt_imports", "purchases"):
        op.add_column(table, sa.Column("from_gmail", sa.Boolean(), server_default=sa.false(), nullable=False))


def downgrade() -> None:
    # Removing provenance would expose Gmail-derived purchases to the assistant.
    connection = op.get_bind()
    for table in ("receipt_imports", "purchases"):
        if connection.execute(sa.text(f"SELECT 1 FROM {table} WHERE from_gmail LIMIT 1")).first():
            raise RuntimeError("Remove Gmail-derived records before downgrading this migration.")
    for table in ("receipt_imports", "purchases"):
        op.drop_column(table, "from_gmail")
