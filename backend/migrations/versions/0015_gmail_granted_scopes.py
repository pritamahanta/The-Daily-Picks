"""Track separately granted Gmail receipt and send permissions."""

from alembic import op
import sqlalchemy as sa


revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("gmail_connections", sa.Column("granted_scopes", sa.Text()))
    op.add_column("gmail_connections", sa.Column("pending_scope", sa.String(128)))
    op.execute(
        "UPDATE gmail_connections SET granted_scopes = 'https://www.googleapis.com/auth/gmail.send' "
        "WHERE encrypted_refresh_token IS NOT NULL"
    )


def downgrade() -> None:
    op.execute(
        "DELETE FROM gmail_connections "
        "WHERE granted_scopes = 'https://www.googleapis.com/auth/gmail.readonly'"
    )
    op.drop_column("gmail_connections", "pending_scope")
    op.drop_column("gmail_connections", "granted_scopes")
