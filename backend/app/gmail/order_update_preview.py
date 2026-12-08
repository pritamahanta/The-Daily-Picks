from collections import defaultdict
from collections.abc import Callable
from email.utils import parseaddr
import re
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Response
import httpx2 as httpx
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_engine
from app.gmail.oauth import gmail_config
from app.gmail.receipt_import import (
    MESSAGES_URL,
    gmail_read_access_token,
    gmail_read_connection,
    message_text,
    recent_message_ids,
)
from app.gmail.routes import AuthenticatedUser
from app.purchases.models import Purchase
from app.receipts.extract import labelled_values, only_value, order_number_pattern


router = APIRouter(prefix="/api/gmail", tags=["gmail"])
SHIPMENT_QUERY = (
    'newer_than:30d -in:sent '
    '{subject:shipped subject:dispatched subject:delivered}'
)
REFUND_QUERY = (
    'newer_than:30d -in:sent '
    '{subject:cancelled subject:canceled subject:refunded subject:refund}'
)
ORDER_NUMBER = r"[a-z0-9][a-z0-9_-]{0,119}"
ORDER_REFERENCE = rf"order(?:[ \t]*#[ \t]*{ORDER_NUMBER})?"
STATUS_WORDS = r"(?:(?:has(?: been)?|was) )?"
SHIPMENT_SUBJECT = re.compile(
    rf"(?:your )?(?:{ORDER_REFERENCE}|(?:package|shipment)(?:[ \t]*#[ \t]*{ORDER_NUMBER})?)"
    rf"[ \t]+{STATUS_WORDS}(shipped|dispatched|delivered)[.!]?",
    re.IGNORECASE | re.ASCII,
)
CANCELLATION_SUBJECT = re.compile(
    rf"(?:your )?{ORDER_REFERENCE} {STATUS_WORDS}cancell?ed[.!]?",
    re.IGNORECASE | re.ASCII,
)
REFUND_SUBJECT = re.compile(
    rf"(?:your )?(?:{ORDER_REFERENCE} {STATUS_WORDS}refunded|"
    rf"refund {STATUS_WORDS}(?:issued|processed)"
    rf"(?: via (?:the )?original payment (?:mode|method))?"
    rf"(?: for (?:your )?{ORDER_REFERENCE})?)[.!]?",
    re.IGNORECASE | re.ASCII,
)
ShipmentStatus = Literal["shipped", "delivered"]
RefundNoticeStatus = Literal["order_cancelled", "refund_reported"]


class OrderNoticePreview[Status: str](BaseModel):
    purchase_id: UUID
    store_name: str
    order_number: str
    currency: str
    suggested_status: Status


def normalized_store(name: str) -> str:
    return "".join(name.split()).casefold()


def shipment_status(subject: str) -> ShipmentStatus | None:
    match = SHIPMENT_SUBJECT.fullmatch(subject)
    if match:
        return "delivered" if match.group(1).lower() == "delivered" else "shipped"
    return None


def refund_status(subject: str) -> RefundNoticeStatus | None:
    if CANCELLATION_SUBJECT.fullmatch(subject):
        return "order_cancelled"
    if REFUND_SUBJECT.fullmatch(subject):
        return "refund_reported"
    return None


def order_notice[Status: str](
    message: dict, classify_subject: Callable[[str], Status | None],
) -> tuple[str, str, Status] | None:
    payload = message.get("payload") or {}
    headers = {part["name"].lower(): part["value"] for part in payload.get("headers", [])}
    subject = " ".join(headers.get("subject", "").split())
    status = classify_subject(subject)
    if status is None:
        return None
    display_name, _ = parseaddr(headers.get("from", ""))
    if not (store := normalized_store(display_name)):
        return None

    body = message_text(payload)
    numbers = order_number_pattern.findall(f"{subject}\n{body}")
    numbers.extend(labelled_values(body, r"order id|order number", allow_layout_spacing=True))
    order_number = only_value(
        value.lower() for value in numbers if re.fullmatch(ORDER_NUMBER, value, re.IGNORECASE | re.ASCII)
    )
    if order_number is None:
        return None
    return store, order_number, status


def preview_updates[Status: str](
    user_id: UUID, query: str, classify_subject: Callable[[str], Status | None],
    preview_type: type[OrderNoticePreview[Status]], error_message: str,
) -> list[OrderNoticePreview[Status]]:
    config = gmail_config()
    if config is None:
        raise HTTPException(status_code=503, detail="Gmail is not configured.")
    connection = gmail_read_connection(user_id)
    token = gmail_read_access_token(config, connection.encrypted_refresh_token)

    notices: dict[tuple[str, str, Status], None] = {}
    try:
        with httpx.Client(headers={"Authorization": f"Bearer {token}"}, timeout=5.0) as client:
            for message_id in recent_message_ids(client, query):
                message = client.get(f"{MESSAGES_URL}/{message_id}", params={"format": "full"})
                if message.status_code == 404:
                    continue
                message.raise_for_status()
                if notice := order_notice(message.json(), classify_subject):
                    notices[notice] = None
    except (httpx.HTTPError, KeyError, TypeError, ValueError):
        raise HTTPException(status_code=502, detail=error_message) from None

    results = []
    if notices:
        order_numbers = {number for _, number, _ in notices}
        statement = select(Purchase.id, Purchase.store_name, Purchase.order_number, Purchase.currency).where(
            Purchase.user_id == user_id, func.lower(Purchase.order_number).in_(order_numbers),
        )
        purchases = defaultdict(list)
        with Session(get_engine()) as session:
            for purchase in session.execute(statement):
                key = normalized_store(purchase.store_name), purchase.order_number.lower()
                purchases[key].append(purchase)
        for store, number, status in notices:
            matches = purchases.get((store, number), [])
            if len(matches) == 1:
                purchase = matches[0]
                results.append(preview_type(
                    purchase_id=purchase.id,
                    store_name=purchase.store_name,
                    order_number=purchase.order_number,
                    currency=purchase.currency,
                    suggested_status=status,
                ))

    return results


@router.post("/preview-shipment-updates")
def preview_shipment_updates(
    current_user: AuthenticatedUser, response: Response,
) -> list[OrderNoticePreview[ShipmentStatus]]:
    response.headers["Cache-Control"] = "no-store"
    return preview_updates(
        current_user.id, SHIPMENT_QUERY, shipment_status, OrderNoticePreview[ShipmentStatus],
        "Could not read recent Gmail shipment notices. Try again.",
    )


@router.post("/preview-refund-updates")
def preview_refund_updates(
    current_user: AuthenticatedUser, response: Response,
) -> list[OrderNoticePreview[RefundNoticeStatus]]:
    response.headers["Cache-Control"] = "no-store"
    return preview_updates(
        current_user.id, REFUND_QUERY, refund_status, OrderNoticePreview[RefundNoticeStatus],
        "Could not read recent Gmail cancellation and refund notices. Try again.",
    )
