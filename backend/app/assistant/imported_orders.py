from datetime import date
from typing import Literal
from uuid import UUID

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.assistant.answers import OrderAnswer
from app.assistant.app_reads import refund_summary
from app.assistant.tools import format_delivery_email, format_refund_email, shipment_summary
from app.database import get_engine
from app.purchases.models import Purchase
from app.purchases.schemas import StoreText


class ImportedOrderLookup(BaseModel):
    model_config = ConfigDict(extra="forbid")
    order_number: StoreText
    store_name: StoreText | None = None
    draft_email: bool = False


class ImportedOrderToolArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    order_number: StoreText
    purpose: Literal["shipment_status", "delivery_email", "refund_status", "refund_email"]


IMPORTED_ORDER_TOOL = {
    "type": "function",
    "name": "look_up_imported_order",
    "description": (
        "Read a Gmail-imported shipment or refund, or create a draft email, using the exact order "
        "number from the user. Choose a purpose based on the request. The app shows the result directly."
    ),
    "parameters": ImportedOrderToolArgs.model_json_schema(),
    "strict": True,
}


def lookup_imported_order(user_id: UUID, lookup: ImportedOrderLookup) -> OrderAnswer:
    purpose = "delivery_email" if lookup.draft_email else "shipment_status"
    return resolve_imported_order(user_id, lookup.order_number, purpose, store_name=lookup.store_name)


def resolve_imported_order(
    user_id: UUID,
    order_number: str,
    purpose: Literal["shipment_status", "delivery_email", "refund_status", "refund_email"],
    *,
    store_name: str | None = None,
) -> OrderAnswer:
    statement = select(Purchase.id, Purchase.store_name, Purchase.order_number, Purchase.currency).where(
        Purchase.user_id == user_id,
        Purchase.from_gmail.is_(True),
        func.lower(Purchase.order_number) == order_number.lower(),
    )
    if store_name:
        statement = statement.where(func.lower(Purchase.store_name) == store_name.lower())
    with Session(get_engine()) as session:
        purchases = session.execute(statement.limit(2)).all()
        if not purchases:
            raise HTTPException(status_code=404, detail="No Gmail-imported purchase matches that order number.")
        if len(purchases) > 1:
            raise HTTPException(status_code=409, detail="More than one purchase matches. Check the store name in Purchases.")
        purchase = purchases[0]
        if purpose == "refund_email":
            draft = format_refund_email(purchase.store_name, purchase.order_number)
            return OrderAnswer.with_draft(draft, local_only=True)
        if purpose == "refund_status":
            return refund_answer(session, purchase)
        return shipment_answer(session, purchase, purpose == "delivery_email")


def refund_answer(session: Session, purchase) -> OrderAnswer:
    summary = refund_summary(session, purchase.id, purchase.currency)
    if not summary["refunds"]:
        return OrderAnswer(
            answer=f"Order {purchase.order_number} has no saved refund updates yet.",
            local_only=True,
        )
    lines = [f"Order {purchase.order_number} · Saved refund updates"]
    for refund in summary["refunds"]:
        line = refund["status"].capitalize()
        if refunded_on := refund["refunded_on"]:
            line += f" · Refunded {refunded_on}"
        elif requested_on := refund["requested_on"]:
            line += f" · Requested {requested_on}"
        lines.append(line)
    if summary["has_more"]:
        lines.append("View the remaining refunds in Orders.")
    return OrderAnswer(answer="\n".join(lines), local_only=True)


def shipment_answer(session: Session, purchase, draft_email: bool) -> OrderAnswer:
    summary = shipment_summary(session, purchase.id)

    order = f"Order {purchase.order_number} from {purchase.store_name}"
    if not summary["shipments"]:
        return OrderAnswer(answer=f"{order} has no saved shipment updates yet.", local_only=True)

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
        lines.append("View the remaining shipments in Orders.")

    draft = None
    if draft_email and overdue_dates:
        draft = format_delivery_email(purchase.store_name, purchase.order_number, date.fromisoformat(min(overdue_dates)))
    elif draft_email:
        lines.append("A draft is available when a saved shipment is overdue.")
    return OrderAnswer(answer="\n".join(lines), draft=draft, local_only=True)
