from datetime import date
from uuid import UUID

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.assistant.agent import OrderAnswer
from app.assistant.tools import format_delivery_email, shipment_summary
from app.database import get_engine
from app.purchases.models import Purchase
from app.purchases.schemas import StoreText


class ImportedOrderLookup(BaseModel):
    model_config = ConfigDict(extra="forbid")
    order_number: StoreText
    store_name: StoreText | None = None
    draft_email: bool = False


def lookup_imported_order(user_id: UUID, lookup: ImportedOrderLookup) -> OrderAnswer:
    statement = select(Purchase.id, Purchase.store_name, Purchase.order_number).where(
        Purchase.user_id == user_id,
        Purchase.from_gmail.is_(True),
        func.lower(Purchase.order_number) == lookup.order_number.lower(),
    )
    if lookup.store_name:
        statement = statement.where(func.lower(Purchase.store_name) == lookup.store_name.lower())
    with Session(get_engine()) as session:
        purchases = session.execute(statement.limit(2)).all()
        if not purchases:
            raise HTTPException(status_code=404, detail="No Gmail-imported purchase matches that order number.")
        if len(purchases) > 1:
            raise HTTPException(status_code=409, detail="More than one purchase matches. Check the store name in Purchases.")
        purchase = purchases[0]
        summary = shipment_summary(session, purchase.id)

    order = f"Order {purchase.order_number} from {purchase.store_name}"
    if not summary["shipments"]:
        return OrderAnswer(answer=f"{order} has no recorded shipments.")

    lines = [f"{order} · Saved shipment updates"]
    overdue_dates = []
    for index, shipment in enumerate(summary["shipments"], start=1):
        details = [shipment["status"].capitalize()]
        if expected := shipment["expected_delivery_on"]:
            details.append(f"Expected {expected}")
        if delivered := shipment["delivered_on"]:
            details.append(f"Delivered {delivered}")
        if shipment["is_overdue"]:
            details.append("Overdue")
            overdue_dates.append(expected)
        elif not expected and shipment["status"] != "delivered":
            details.append("No expected delivery date")
        lines.append(f"{index}. {' · '.join(details)}")
    if summary["has_more"]:
        lines.append("View the remaining shipments in Purchases.")

    draft = None
    if lookup.draft_email and overdue_dates:
        draft = format_delivery_email(purchase.store_name, purchase.order_number, date.fromisoformat(min(overdue_dates)))
    elif lookup.draft_email:
        lines.append("A draft is available when a saved shipment is overdue.")
    return OrderAnswer(answer="\n".join(lines), draft=draft)
