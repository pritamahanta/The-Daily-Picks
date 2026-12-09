from datetime import date, datetime, timedelta, timezone
import re
from typing import Annotated
from uuid import UUID

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, StringConstraints, ValidationError
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.assistant.app_reads import APP_READ_TOOLS, READ_ACTIONS, call_read_tool
from app.database import get_engine
from app.purchases.models import Purchase, PurchaseItem
from app.shipments.models import Shipment
from app.stores.catalogs import STOREFRONTS


class SearchArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    query: Annotated[str, StringConstraints(
        strip_whitespace=True, min_length=1, max_length=120, pattern=r"^[^\x00]+$"
    )]


class ShipmentArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    purchase_id: UUID


class DeliveryEmailDraft(BaseModel):
    subject: str
    body: str
    recipient: str | None = None


class RefundEmailDraft(DeliveryEmailDraft):
    pass


TOOLS = [
    *APP_READ_TOOLS,
    {
        "type": "function",
        "name": "search_purchases",
        "description": (
            "Search the signed-in customer's purchases by store name, order number, or item name. "
            "Use a short phrase, such as the brand or the order number."
        ),
        "parameters": SearchArgs.model_json_schema(),
        "strict": True,
    },
    {
        "type": "function",
        "name": "get_shipments",
        "description": (
            "Read saved shipment updates, expected delivery dates, and overdue flags "
            "for a purchase ID from search_purchases."
        ),
        "parameters": ShipmentArgs.model_json_schema(),
        "strict": True,
    },
    {
        "type": "function",
        "name": "draft_delivery_email",
        "description": (
            "Create a reviewable delivery update email for an overdue shipment, "
            "using the purchase ID from search_purchases."
        ),
        "parameters": ShipmentArgs.model_json_schema(),
        "strict": True,
    },
    {
        "type": "function",
        "name": "draft_refund_email",
        "description": (
            "Draft an email asking about a refund for a single matched order when the user asks for a refund email. "
            "Use the purchase ID from search_purchases. No shipment or refund record is needed."
        ),
        "parameters": ShipmentArgs.model_json_schema(),
        "strict": True,
    },
]

SEARCH_LIMIT = 5
SHIPMENT_LIMIT = 10
DELIVERY_TIMEZONE = timezone(timedelta(hours=5, minutes=30), "IST")


def search_purchases(user_id: UUID, query: str) -> dict:
    statement = (
        select(Purchase.id, Purchase.store_name, Purchase.order_number, Purchase.purchased_on)
        .where(
            Purchase.user_id == user_id,
            Purchase.from_gmail.is_(False),
            or_(
                Purchase.store_name.icontains(query, autoescape=True),
                Purchase.order_number.icontains(query, autoescape=True),
                Purchase.items.any(PurchaseItem.name.icontains(query, autoescape=True)),
            ),
        )
        .order_by(Purchase.purchased_on.desc(), Purchase.created_at.desc(), Purchase.id.desc())
        .limit(SEARCH_LIMIT + 1)
    )
    with Session(get_engine()) as session:
        rows = session.execute(statement).mappings().all()

    return {
        "purchases": [
            {
                "purchase_id": str(row.id),
                "store_name": row.store_name,
                "order_number": row.order_number,
                "purchased_on": row.purchased_on.isoformat(),
            }
            for row in rows[:SEARCH_LIMIT]
        ],
        "has_more": len(rows) > SEARCH_LIMIT,
    }


def get_shipments(user_id: UUID, purchase_id: UUID) -> dict:
    with Session(get_engine()) as session:
        visible = session.scalar(select(Purchase.id).where(
            Purchase.id == purchase_id,
            Purchase.user_id == user_id,
            Purchase.from_gmail.is_(False),
        ))
        if visible is None:
            raise HTTPException(status_code=404, detail="Purchase not found")
        return shipment_summary(session, purchase_id)


def shipment_summary(session: Session, purchase_id: UUID) -> dict:
    statement = (
        select(
            Shipment.status,
            Shipment.carrier,
            Shipment.shipped_on,
            Shipment.delivered_on,
            Shipment.expected_delivery_on,
        )
        .where(Shipment.purchase_id == purchase_id)
        .order_by(Shipment.created_at.desc(), Shipment.id.desc())
        .limit(SHIPMENT_LIMIT + 1)
    )
    rows = session.execute(statement).mappings().all()

    today = datetime.now(DELIVERY_TIMEZONE).date()
    return {
        "shipments": [
            {
                "status": row.status,
                "carrier": row.carrier,
                "shipped_on": row.shipped_on.isoformat() if row.shipped_on else None,
                "delivered_on": row.delivered_on.isoformat() if row.delivered_on else None,
                "expected_delivery_on": (
                    row.expected_delivery_on.isoformat() if row.expected_delivery_on else None
                ),
                "is_overdue": (
                    row.status != "delivered" and row.expected_delivery_on < today
                    if row.expected_delivery_on else None
                ),
            }
            for row in rows[:SHIPMENT_LIMIT]
        ],
        "has_more": len(rows) > SHIPMENT_LIMIT,
    }


def draft_delivery_email(user_id: UUID, purchase_id: UUID) -> dict | DeliveryEmailDraft:
    today = datetime.now(DELIVERY_TIMEZONE).date()
    statement = (
        select(
            Purchase.store_name,
            Purchase.order_number,
            func.min(Shipment.expected_delivery_on).label("expected_on"),
        )
        .join(Shipment, Shipment.purchase_id == Purchase.id)
        .where(
            Purchase.id == purchase_id,
            Purchase.user_id == user_id,
            Purchase.from_gmail.is_(False),
            Purchase.order_number.is_not(None),
            Shipment.status.in_(("pending", "shipped")),
            Shipment.expected_delivery_on < today,
        )
        .group_by(Purchase.id)
    )
    with Session(get_engine()) as session:
        record = session.execute(statement).one_or_none()

    if record is None:
        return {"error": "No overdue shipment with a saved order number was found for this purchase."}

    return format_delivery_email(record.store_name, record.order_number, record.expected_on)


def support_recipient(store_name: str) -> str | None:
    normalized = re.sub(r"[^a-z0-9]+", " ", store_name.casefold()).strip()
    return next((store.support_email for store in STOREFRONTS if store.mention.fullmatch(normalized)), None)


def format_delivery_email(store_name: str, order_number: str, expected_on: date) -> DeliveryEmailDraft:
    store_name = " ".join(store_name.split())
    order_number = " ".join(order_number.split())
    return DeliveryEmailDraft(
        recipient=support_recipient(store_name),
        subject=f"Delivery update for order {order_number}",
        body=(
            f"Hello {store_name} support,\n\n"
            f"Could you please share an update on order {order_number}? "
            f"A shipment was expected on {expected_on.isoformat()}, and that date has passed. "
            "Could you confirm its current status and provide an updated delivery date?\n\n"
            "Thank you."
        ),
    )


def format_refund_email(store_name: str, order_number: str) -> RefundEmailDraft:
    store_name = " ".join(store_name.split())
    order_number = " ".join(order_number.split())
    return RefundEmailDraft(
        recipient=support_recipient(store_name),
        subject=f"Refund follow-up for order {order_number}",
        body=(
            f"Hello {store_name} support,\n\n"
            f"Could you please confirm the refund status for order {order_number} and let me know "
            "when I should expect to receive the money? If it has already been issued, please share "
            "the refund reference number so I can follow up with my payment provider.\n\n"
            "Thank you."
        ),
    )


def draft_refund_email(user_id: UUID, purchase_id: UUID) -> dict | RefundEmailDraft:
    statement = select(Purchase.store_name, Purchase.order_number).where(
        Purchase.id == purchase_id,
        Purchase.user_id == user_id,
        Purchase.from_gmail.is_(False),
    )
    with Session(get_engine()) as session:
        record = session.execute(statement).one_or_none()
    if record is None or not record.order_number:
        return {"error": "Ask for the order number if it is missing from the saved purchase."}
    return format_refund_email(record.store_name, record.order_number)


def call_tool(user_id: UUID, name: str, arguments: str) -> dict | DeliveryEmailDraft:
    try:
        if name in READ_ACTIONS:
            return call_read_tool(user_id, name, arguments)
        if name == "search_purchases":
            filters = SearchArgs.model_validate_json(arguments)
            return search_purchases(user_id, filters.query)
        if name == "get_shipments":
            selection = ShipmentArgs.model_validate_json(arguments)
            return get_shipments(user_id, selection.purchase_id)
        if name == "draft_delivery_email":
            selection = ShipmentArgs.model_validate_json(arguments)
            return draft_delivery_email(user_id, selection.purchase_id)
        if name == "draft_refund_email":
            selection = ShipmentArgs.model_validate_json(arguments)
            return draft_refund_email(user_id, selection.purchase_id)
    except ValidationError:
        return {"error": "Invalid arguments for this tool."}
    except HTTPException as error:
        if error.status_code == 422 and name == "read_monthly_spending":
            return {"error": "Enter a valid month in YYYY-MM format."}
        if error.status_code != 404:
            raise
        return {"error": "Purchase not found."}

    return {"error": "Unknown tool."}
