from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.collections.history import recent_saved_products
from app.database import get_engine
from app.preferences.profile import load_preferences
from app.purchases.models import Purchase, PurchaseItem


HISTORY_LIMIT = 12


def load_shopping_context(user_id: UUID) -> dict:
    recent_items = (
        select(PurchaseItem.name)
        .join(Purchase, Purchase.id == PurchaseItem.purchase_id)
        .where(Purchase.user_id == user_id)
        .order_by(Purchase.purchased_on.desc(), Purchase.created_at.desc(), Purchase.id.desc(), PurchaseItem.position)
        .limit(HISTORY_LIMIT * 3)
    )
    with Session(get_engine()) as session:
        purchased_names = list(dict.fromkeys(session.scalars(recent_items)))
    saved_names = list(dict.fromkeys(name for _, name in recent_saved_products(user_id)))
    return {
        "preferences": load_preferences(user_id).model_dump(exclude_defaults=True),
        "recent_saves": [name[:100] for name in saved_names[:HISTORY_LIMIT]],
        "recent_purchase_items": [name[:100] for name in purchased_names[:HISTORY_LIMIT]],
    }
