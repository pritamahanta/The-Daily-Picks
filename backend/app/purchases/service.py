from uuid import UUID

from sqlalchemy.orm import Session

from app.purchases.models import Purchase, PurchaseItem
from app.purchases.schemas import CreatePurchaseRequest


def add_purchase(session: Session, user_id: UUID, payload: CreatePurchaseRequest) -> Purchase:
    purchase = Purchase(
        user_id=user_id,
        **payload.model_dump(exclude={"items"}),
        items=[
            PurchaseItem(position=position, **item.model_dump())
            for position, item in enumerate(payload.items, start=1)
        ],
    )
    session.add(purchase)
    session.flush()
    return purchase
