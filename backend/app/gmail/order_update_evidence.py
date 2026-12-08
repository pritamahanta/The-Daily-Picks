from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from email.utils import getaddresses
import re
from typing import Literal
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from app.gmail.order_update_preview import normalized_store, order_notice, refund_status, shipment_status
from app.gmail.receipt_import import message_text
from app.receipts.extract import labelled_values, only_value, read_date, read_rupee_total
from app.stores.catalogs import STOREFRONTS


INDIA = ZoneInfo("Asia/Kolkata")
_NOTICE_DOMAINS = {
    normalized_store(store.name): urlsplit(store.origin).hostname.removeprefix("www.")
    for store in STOREFRONTS
}
_IDENTIFIER = re.compile(r"(?=.{4,120}\Z)(?=.*[0-9])[a-z0-9][a-z0-9_-]+", re.IGNORECASE | re.ASCII)
_DMARC = re.compile(r"dmarc=pass(?:\s+\([^()]*\))*\s+header\.from=([a-z0-9.-]+)", re.IGNORECASE | re.ASCII)


@dataclass(frozen=True)
class OrderUpdate:
    store: str
    order_number: str
    status: Literal["shipped", "delivered", "refund_reported"]
    received_at: datetime
    reference: str
    event_date: date | None = None
    amount_minor: int | None = None


def _authenticated_sender(headers: list[dict], store: str) -> bool:
    expected_domain = _NOTICE_DOMAINS.get(store)
    if expected_domain is None:
        return False
    from_values = [header["value"] for header in headers if header["name"].lower() == "from"]
    if len(from_values) != 1:
        return False
    addresses = getaddresses(from_values)
    if len(addresses) != 1 or addresses[0][1].rpartition("@")[2].lower() != expected_domain:
        return False

    gmail_results = []
    for header in headers:
        if header["name"].lower() == "authentication-results":
            authority, _, results = header["value"].partition(";")
            if authority.strip().lower() == "mx.google.com":
                gmail_results.append(results)
    if len(gmail_results) != 1:
        return False
    methods = [part.strip() for part in gmail_results[0].split(";") if part.strip().lower().startswith("dmarc=")]
    if len(methods) != 1:
        return False
    verified = _DMARC.fullmatch(methods[0])
    return bool(verified and verified[1].lower() == expected_domain)


def extract_order_update(message: dict, *, now: datetime) -> OrderUpdate | None:
    if {"SENT", "DRAFT", "SPAM", "TRASH"}.intersection(message.get("labelIds", [])):
        return None
    notice = order_notice(message, lambda subject: shipment_status(subject) or refund_status(subject))
    if notice is None:
        return None
    store, order_number, status = notice
    payload = message.get("payload") or {}
    if status == "order_cancelled" or not _authenticated_sender(payload.get("headers", []), store):
        return None

    received = message.get("internalDate", "")
    if not isinstance(received, str) or not re.fullmatch(r"[0-9]{13}", received):
        return None
    received_at = datetime.fromtimestamp(int(received) / 1000, tz=UTC)
    if not now - timedelta(days=30) <= received_at <= now:
        return None

    body = message_text(payload)
    labels = r"refund reference(?: number)?|refund id" if status == "refund_reported" else r"tracking number|tracking id|awb(?: number)?"
    references = labelled_values(body, labels, allow_layout_spacing=True)
    if not references or any(_IDENTIFIER.fullmatch(value) is None for value in references):
        return None
    if only_value(value.casefold() for value in references) is None:
        return None
    reference = references[0]

    if status == "refund_reported":
        amounts = labelled_values(body, r"refund amount|amount refunded", allow_layout_spacing=True)
        amount = only_value(read_rupee_total(value) for value in amounts)
        if amount is None or amount <= 0:
            return None
        return OrderUpdate(store, order_number, status, received_at, reference, amount_minor=amount)

    date_labels = r"delivered on|delivery date" if status == "delivered" else r"shipped on|shipped date|dispatch date"
    dates = labelled_values(body, date_labels, allow_layout_spacing=True)
    event_date = only_value(read_date(value) for value in dates)
    if dates and (event_date is None or event_date > received_at.astimezone(INDIA).date()):
        return None
    return OrderUpdate(store, order_number, status, received_at, reference, event_date=event_date)
