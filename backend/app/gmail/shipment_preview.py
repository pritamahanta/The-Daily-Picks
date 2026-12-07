from collections import defaultdict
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
ORDER_NUMBER = r"[a-z0-9][a-z0-9_-]{0,119}"
NOTICE_SUBJECT = re.compile(
    rf"(?:your )?(?:order|package|shipment)(?:[ \t]*#[ \t]*{ORDER_NUMBER})?[ \t]+"
    r"(?:(?:has(?: been)?|was) )?(shipped|dispatched|delivered)[.!]?",
    re.IGNORECASE | re.ASCII,
)
ShipmentStatus = Literal["shipped", "delivered"]


class ShipmentNoticePreview(BaseModel):
    purchase_id: UUID
    store_name: str
    order_number: str
    suggested_status: ShipmentStatus


def normalized_store(name: str) -> str:
    return " ".join(name.split()).casefold()


def shipment_notice(message: dict) -> tuple[str, str, ShipmentStatus] | None:
    payload = message.get("payload") or {}
    headers = {part["name"].lower(): part["value"] for part in payload.get("headers", [])}
    subject = " ".join(headers.get("subject", "").split())
    match = NOTICE_SUBJECT.fullmatch(subject)
    if match is None:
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
    status: ShipmentStatus = "delivered" if match.group(1).lower() == "delivered" else "shipped"
    return store, order_number, status


@router.post("/preview-shipment-updates")
def preview_shipment_updates(current_user: AuthenticatedUser, response: Response) -> list[ShipmentNoticePreview]:
    config = gmail_config()
    if config is None:
        raise HTTPException(status_code=503, detail="Gmail is not configured.")
    connection = gmail_read_connection(current_user.id)
    token = gmail_read_access_token(config, connection.encrypted_refresh_token)

    notices: dict[tuple[str, str, ShipmentStatus], None] = {}
    try:
        with httpx.Client(headers={"Authorization": f"Bearer {token}"}, timeout=5.0) as client:
            for message_id in recent_message_ids(client, SHIPMENT_QUERY):
                message = client.get(f"{MESSAGES_URL}/{message_id}", params={"format": "full"})
                if message.status_code == 404:
                    continue
                message.raise_for_status()
                if notice := shipment_notice(message.json()):
                    notices[notice] = None
    except (httpx.HTTPError, KeyError, TypeError, ValueError):
        raise HTTPException(status_code=502, detail="Could not read recent Gmail shipment notices. Try again.") from None

    results = []
    if notices:
        order_numbers = {number for _, number, _ in notices}
        statement = select(Purchase.id, Purchase.store_name, Purchase.order_number).where(
            Purchase.user_id == current_user.id, func.lower(Purchase.order_number).in_(order_numbers),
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
                results.append(ShipmentNoticePreview(
                    purchase_id=purchase.id,
                    store_name=purchase.store_name,
                    order_number=purchase.order_number,
                    suggested_status=status,
                ))

    response.headers["Cache-Control"] = "no-store"
    return results
