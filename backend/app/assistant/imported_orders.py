from datetime import date
import re
from uuid import UUID

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.assistant.agent import OrderAnswer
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
        return shipment_answer(session, purchases[0], lookup.draft_email)


def answer_imported_order_question(user_id: UUID, question: str) -> OrderAnswer | None:
    references = {
        word.lower()
        for word in re.findall(r"[A-Za-z0-9]+(?:[-/_][A-Za-z0-9]+)*", question)
        if 4 <= len(word) <= 120 and any(char.isdigit() for char in word)
    }
    if not references:
        return None
    statement = select(Purchase.id, Purchase.store_name, Purchase.order_number, Purchase.currency).where(
        Purchase.user_id == user_id,
        Purchase.from_gmail.is_(True),
        func.lower(Purchase.order_number).in_(references),
    )
    with Session(get_engine()) as session:
        purchases = session.execute(statement.limit(2)).all()
        if not purchases:
            return None
        if len(purchases) > 1:
            return OrderAnswer(answer="Which order do you mean? Check its order number in Orders.", local_only=True)
        purchase = purchases[0]
        draft_email = bool(re.search(r"\b(?:draft|write|compose|email|mail)\b", question, re.IGNORECASE))
        if re.search(r"\brefunds?\b", question, re.IGNORECASE):
            if draft_email:
                return OrderAnswer.with_draft(
                    format_refund_email(purchase.store_name, purchase.order_number), local_only=True,
                )
            refunds = refund_summary(session, purchase.id, purchase.currency)
            if not refunds["refunds"]:
                return OrderAnswer(
                    answer=f"Order {purchase.order_number} has no saved refund updates yet.",
                    local_only=True,
                )
            lines = [f"Order {purchase.order_number} · Saved refund updates"]
            for refund in refunds["refunds"]:
                line = refund["status"].capitalize()
                if refunded_on := refund["refunded_on"]:
                    line += f" · Refunded {refunded_on}"
                elif requested_on := refund["requested_on"]:
                    line += f" · Requested {requested_on}"
                lines.append(line)
            if refunds["has_more"]:
                lines.append("View the remaining refunds in Orders.")
            return OrderAnswer(answer="\n".join(lines), local_only=True)
        return shipment_answer(session, purchase, draft_email)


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
