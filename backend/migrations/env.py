from alembic import context

import app.collections.models
import app.gmail.models  # Register Gmail connections for Alembic schema checks.
import app.preferences.models
import app.purchases.models  # Register purchases for Alembic schema checks.
import app.receipts.models  # Register receipt imports for Alembic schema checks.
import app.refunds.models  # Register refunds for Alembic schema checks.
import app.shipments.models  # Register shipments for Alembic schema checks.
import app.stores.models  # Register saved stores for Alembic schema checks.
from app.database import database_url, get_engine
from app.models import Base


def run_migrations_offline() -> None:
    context.configure(
        url=database_url(),
        target_metadata=Base.metadata,
        literal_binds=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    with get_engine().connect() as connection:
        context.configure(connection=connection, target_metadata=Base.metadata)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
