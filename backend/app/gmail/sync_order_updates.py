from collections import defaultdict
from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID

from fastapi import HTTPException
import httpx2 as httpx
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_engine
from app.gmail.models import GmailConnection
from app.gmail.oauth import READ_SCOPE, gmail_config
from app.gmail.order_update_evidence import INDIA, OrderUpdate, extract_order_update
from app.gmail.order_update_preview import REFUND_QUERY, SHIPMENT_QUERY, normalized_store
from app.gmail.receipt_import import MESSAGES_URL, gmail_read_access_token, gmail_read_connection, recent_message_ids
from app.purchases.models import Purchase
from app.refunds.models import Refund
from app.shipments.models import Shipment


@dataclass
class AppliedUpdates:
    shipments: int = 0
    pending_refunds: int = 0


def apply_shipment(session: Session, purchase: Purchase, update: OrderUpdate) -> bool:
    shipments = list(session.scalars(
        select(Shipment).where(Shipment.purchase_id == purchase.id).with_for_update(),
    ))
    matches = [
        shipment for shipment in shipments
        if (shipment.tracking_number or "").strip().casefold() == update.reference.casefold()
    ]
    if len(matches) > 1:
        return False
    if not matches:
        if (update.status == "delivered" and shipments) or any(
            not (shipment.tracking_number or "").strip() for shipment in shipments
        ):
            return False
        session.add(Shipment(
            purchase_id=purchase.id,
            status=update.status,
            tracking_number=update.reference,
            shipped_on=update.event_date if update.status == "shipped" else None,
            delivered_on=update.event_date if update.status == "delivered" else None,
            expected_delivery_on=update.expected_delivery_on,
        ))
        return True

    shipment = matches[0]
    if shipment.status == "delivered":
        return False
    if update.status == "delivered":
        if update.event_date and shipment.shipped_on and update.event_date < shipment.shipped_on:
            return False
        shipment.status = "delivered"
        shipment.delivered_on = update.event_date
        return True
    if shipment.status == "pending":
        shipment.status = "shipped"
        shipment.shipped_on = update.event_date
        if update.expected_delivery_on is not None:
            shipment.expected_delivery_on = update.expected_delivery_on
        return True
    if shipment.expected_delivery_on is None and update.expected_delivery_on is not None:
        shipment.expected_delivery_on = update.expected_delivery_on
        return True
    return False


def apply_pending_refund(session: Session, purchase: Purchase, update: OrderUpdate) -> bool:
    amount = update.amount_minor
    if purchase.currency != "INR" or amount is None:
        return False
    refunds = list(session.scalars(select(Refund).where(Refund.purchase_id == purchase.id)))
    total = 0
    for refund in refunds:
        reference = (refund.refund_reference or "").strip().casefold()
        if reference == update.reference.casefold():
            return False
        if refund.status in {"pending", "confirmed"}:
            if not reference and refund.amount_minor == amount:
                return False
            total += refund.amount_minor
    if total + amount > purchase.total_minor:
        return False
    # Issuance email is sufficient to track a pending refund; receipt of the money is a separate event.
    session.add(Refund(
        purchase_id=purchase.id,
        amount_minor=amount,
        status="pending",
        refund_reference=update.reference,
    ))
    return True


def apply_updates(session: Session, user_id: UUID, updates: list[OrderUpdate]) -> AppliedUpdates:
    counts = AppliedUpdates()
    if not updates:
        return counts
    numbers = {update.order_number for update in updates}
    statement = (
        select(Purchase)
        .where(Purchase.user_id == user_id, func.lower(Purchase.order_number).in_(numbers))
        .order_by(Purchase.id)
        .with_for_update()
    )
    purchases = defaultdict(list)
    for purchase in session.scalars(statement):
        purchases[normalized_store(purchase.store_name), purchase.order_number.lower()].append(purchase)

    for update in sorted(updates, key=lambda item: (item.received_at, item.status == "delivered")):
        matches = purchases.get((update.store, update.order_number), [])
        if len(matches) != 1:
            continue
        purchase = matches[0]
        received_on = update.received_at.astimezone(INDIA).date()
        if received_on < purchase.purchased_on or (update.event_date and update.event_date < purchase.purchased_on):
            continue
        if update.status == "refund_reported":
            counts.pending_refunds += apply_pending_refund(session, purchase, update)
        else:
            counts.shipments += apply_shipment(session, purchase, update)
    return counts


def sync_order_updates_for_user(user_id: UUID, *, sync_token: UUID, order_token: UUID) -> AppliedUpdates:
    config = gmail_config()
    if config is None:
        raise HTTPException(status_code=503, detail="Gmail is not configured.")
    connection = gmail_read_connection(user_id, sync_token)
    if connection.order_update_sync_token != order_token:
        raise HTTPException(status_code=409, detail="Gmail order update sync preference changed.")
    encrypted_token = connection.encrypted_refresh_token
    access_token = gmail_read_access_token(config, encrypted_token)
    now = datetime.now(UTC)
    updates = []
    try:
        with httpx.Client(headers={"Authorization": f"Bearer {access_token}"}, timeout=5.0) as client:
            ids = recent_message_ids(client, SHIPMENT_QUERY) | recent_message_ids(client, REFUND_QUERY)
            for message_id in ids:
                message = client.get(f"{MESSAGES_URL}/{message_id}", params={"format": "full"})
                if message.status_code == 404:
                    continue
                message.raise_for_status()
                if update := extract_order_update(message.json(), now=now):
                    updates.append(update)
    except (httpx.HTTPError, KeyError, TypeError, ValueError, OverflowError):
        raise HTTPException(status_code=502, detail="Could not read recent Gmail order updates.") from None

    with Session(get_engine()) as session, session.begin():
        current = session.get(GmailConnection, user_id, with_for_update=True)
        if (
            current is None or current.receipt_sync_token != sync_token
            or current.order_update_sync_token != order_token
            or current.encrypted_refresh_token != encrypted_token or not current.has_scope(READ_SCOPE)
        ):
            raise HTTPException(status_code=409, detail="Gmail order update sync preference changed.")
        return apply_updates(session, user_id, updates)
