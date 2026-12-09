from base64 import b64decode
from binascii import Error as Base64Error
from datetime import UTC, datetime
from email.utils import parseaddr
from hashlib import sha256
from html.parser import HTMLParser
import re
from uuid import UUID

from fastapi import APIRouter, HTTPException, Response
import httpx2 as httpx
from pydantic import BaseModel, ValidationError
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.database import get_engine
from app.gmail.models import GmailConnection
from app.gmail.oauth import READ_SCOPE, GmailConfig, GmailOAuthError, gmail_config, refresh_access_token
from app.gmail.routes import AuthenticatedUser
from app.models import User
from app.purchases.models import Purchase
from app.purchases.schemas import CreatePurchaseRequest
from app.purchases.service import add_purchase
from app.receipts.extract import extract_receipt, store_adapter
from app.receipts.models import ReceiptImport


router = APIRouter(prefix="/api/gmail", tags=["gmail"])
MESSAGES_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages"
IMPORT_LIMIT = 20
MAX_ENCODED_BODY = 340_000
RECEIPT_QUERY = (
    'newer_than:30d -in:sent '
    '{subject:"order confirmation" subject:"thank you for your order" '
    'subject:"thanks for your order" (subject:order subject:confirmed) (subject:order subject:placed)}'
)
MESSAGE_ID = re.compile(r"[a-zA-Z0-9_-]{1,120}")


class GmailImportResult(BaseModel):
    added: int
    already_present: int
    skipped: int
    orders_recorded: int = 0


class ReceiptHTMLText(HTMLParser):
    ignored_tags = {"head", "script", "style", "template"}
    layout_tags = {"br", "div", "p", "li", "tr", "td", "th", "h1", "h2", "h3", "hr"}

    def __init__(self) -> None:
        super().__init__()
        self.chunks: list[str] = []
        self.ignored: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in self.ignored_tags:
            self.ignored.append(tag)
        elif not self.ignored and tag in self.layout_tags:
            self.chunks.append("\n")

    def handle_endtag(self, tag: str) -> None:
        if self.ignored:
            if tag == self.ignored[-1]:
                self.ignored.pop()
        elif tag in self.layout_tags:
            self.chunks.append("\n")

    def handle_data(self, data: str) -> None:
        if not self.ignored:
            self.chunks.append(re.sub(r"\s+", " ", data))

    def text(self) -> str:
        return "\n".join(line.strip() for line in "".join(self.chunks).splitlines() if line.strip())


def find_message_body(part: dict, mime_type: str, depth: int = 0) -> str:
    if depth >= 12 or part.get("filename"):
        return ""
    if part.get("mimeType") == mime_type:
        body = part.get("body") or {}
        encoded = body.get("data", "")
        if not isinstance(encoded, str) or len(encoded) > MAX_ENCODED_BODY:
            return ""
        try:
            decoded = b64decode(encoded + "=" * (-len(encoded) % 4), altchars=b"-_", validate=True)
        except (Base64Error, ValueError):
            return ""
        return decoded[:250_000].decode("utf-8", errors="replace")
    if not (part.get("mimeType") or "").startswith("multipart/"):
        return ""
    for child in part.get("parts") or []:
        if (text := find_message_body(child, mime_type, depth + 1)).strip():
            return text
    return ""


def message_text(payload: dict) -> str:
    body = find_message_body(payload, "text/plain")
    if body.strip():
        return body
    html = find_message_body(payload, "text/html")
    if not html.strip():
        return ""
    parser = ReceiptHTMLText()
    parser.feed(html)
    parser.close()
    return parser.text()


def recent_message_ids(client: httpx.Client, query: str) -> dict[str, None]:
    listing = client.get(MESSAGES_URL, params={"q": query, "maxResults": IMPORT_LIMIT})
    listing.raise_for_status()
    return dict.fromkeys(
        row["id"] for row in listing.json().get("messages", [])[:IMPORT_LIMIT]
        if isinstance(row.get("id"), str) and MESSAGE_ID.fullmatch(row["id"])
    )


def gmail_read_connection(user_id: UUID, sync_token: UUID | None = None) -> GmailConnection:
    with Session(get_engine()) as session:
        connection = session.get(GmailConnection, user_id)
        if connection is None or not connection.email or not connection.has_scope(READ_SCOPE):
            raise HTTPException(status_code=409, detail="Allow Gmail receipt access before importing.")
        if sync_token is not None and connection.receipt_sync_token != sync_token:
            raise HTTPException(status_code=409, detail="Gmail receipt sync preference changed.")
        return connection


def gmail_read_access_token(config: GmailConfig, encrypted_token: str) -> str:
    try:
        return refresh_access_token(config, encrypted_token)
    except GmailOAuthError:
        raise HTTPException(status_code=502, detail="Could not access Gmail. Reconnect the account and try again.") from None


def receipt_draft(message: dict) -> dict | None:
    payload = message.get("payload") or {}
    headers = {part["name"].lower(): part["value"] for part in payload.get("headers", [])}
    body = message_text(payload)
    if not body:
        return None

    draft = extract_receipt(headers.get("subject", ""), body)
    if draft.order_number is None and draft.total_minor is None:
        return None
    if draft.store_name is None:
        display_name, _ = parseaddr(headers.get("from", ""))
        try:
            draft.store_name = store_adapter.validate_python(" ".join(display_name.split()))
        except ValidationError:
            pass

    summary = draft.store_name or "Store receipt"
    if draft.order_number:
        summary += f" · Order {draft.order_number}"
    return {
        "subject": summary,
        "sender_email": "",
        "body_text": "",
        "status": "needs_review",
        "from_gmail": True,
        "draft_data": draft.model_dump(mode="json"),
    }


@router.post("/import-receipts")
def import_recent_receipts(current_user: AuthenticatedUser, response: Response) -> GmailImportResult:
    result = import_receipts_for_user(current_user.id)
    response.headers["Cache-Control"] = "no-store"
    return result


def record_verified_orders(session: Session, user_id: UUID, verified: dict[str, CreatePurchaseRequest]) -> int:
    receipts = list(session.scalars(select(ReceiptImport).where(
        ReceiptImport.user_id == user_id,
        ReceiptImport.provider_message_id.in_(verified),
        ReceiptImport.status == "needs_review",
    ).order_by(ReceiptImport.id).with_for_update()))
    if not receipts:
        return 0
    # Lock the same account row as manual receipt approval, after locking receipts.
    session.execute(select(User.id).where(User.id == user_id).with_for_update(key_share=True))
    recorded = 0
    for receipt in receipts:
        payload = verified[receipt.provider_message_id]
        candidates = session.scalars(select(Purchase).where(
            Purchase.user_id == user_id,
            func.lower(Purchase.order_number) == payload.order_number.casefold(),
        )).all()
        store_key = "".join(payload.store_name.split()).casefold()
        matches = [order for order in candidates if "".join(order.store_name.split()).casefold() == store_key]
        if len(matches) > 1:
            continue
        if matches:
            purchase = matches[0]
            if purchase.total_minor != payload.total_minor or purchase.currency != payload.currency:
                continue
        else:
            purchase = add_purchase(session, user_id, payload)
            purchase.from_gmail = True
            recorded += 1
        receipt.purchase_id = purchase.id
        receipt.status = "imported"
    return recorded


def import_receipts_for_user(
    user_id: UUID, *, sync_token: UUID | None = None, order_token: UUID | None = None,
    recheck_drafts: bool = False,
) -> GmailImportResult:
    from app.gmail.order_update_evidence import verified_purchase

    config = gmail_config()
    if config is None:
        raise HTTPException(status_code=503, detail="Gmail is not configured.")

    connection = gmail_read_connection(user_id, sync_token)
    email = connection.email
    encrypted_token = connection.encrypted_refresh_token
    access_token = gmail_read_access_token(config, encrypted_token)

    candidates = []
    verified = {}
    now = datetime.now(UTC)
    skipped = 0
    try:
        with httpx.Client(headers={"Authorization": f"Bearer {access_token}"}, timeout=5.0) as client:
            message_ids = recent_message_ids(client, RECEIPT_QUERY)
            keys = {
                message_id: "gmail:" + sha256(f"{email.casefold()}:{message_id}".encode()).hexdigest()
                for message_id in message_ids
            }
            with Session(get_engine()) as session:
                known = dict(session.execute(select(ReceiptImport.provider_message_id, ReceiptImport.status).where(
                    ReceiptImport.user_id == user_id,
                    ReceiptImport.provider_message_id.in_(list(keys.values())),
                )).all())
            for message_id, key in keys.items():
                if key in known and not (order_token and recheck_drafts and known[key] == "needs_review"):
                    continue
                message = client.get(f"{MESSAGES_URL}/{message_id}", params={"format": "full"})
                if message.status_code == 404:
                    skipped += 1
                    continue
                message.raise_for_status()
                data = message.json()
                draft = receipt_draft(data)
                if draft is None:
                    skipped += 1
                    continue
                if key not in known:
                    candidates.append(dict(draft, user_id=user_id, provider_message_id=key))
                if order_token and (purchase := verified_purchase(data, draft["draft_data"], now=now)):
                    verified[key] = purchase
    except (httpx.HTTPError, KeyError, TypeError, ValueError, OverflowError):
        raise HTTPException(status_code=502, detail="Could not read recent Gmail receipts. Try again.") from None

    added = 0
    recorded = 0
    if candidates or verified:
        with Session(get_engine()) as session, session.begin():
            current = session.get(GmailConnection, user_id, with_for_update=True)
            if current is None or current.encrypted_refresh_token != encrypted_token or not current.has_scope(READ_SCOPE):
                raise HTTPException(status_code=409, detail="The Gmail connection changed. Start the import again.")
            if sync_token is not None and current.receipt_sync_token != sync_token:
                raise HTTPException(status_code=409, detail="Gmail receipt sync preference changed.")
            if order_token is not None and current.order_update_sync_token != order_token:
                raise HTTPException(status_code=409, detail="Gmail order update sync preference changed.")
            if candidates:
                statement = (
                    insert(ReceiptImport).values(candidates)
                    .on_conflict_do_nothing(index_elements=[ReceiptImport.user_id, ReceiptImport.provider_message_id])
                    .returning(ReceiptImport.id)
                )
                added = len(session.scalars(statement).all())
            if verified:
                recorded = record_verified_orders(session, user_id, verified)

    return GmailImportResult(added=added, already_present=len(known) + len(candidates) - added,
                            skipped=skipped, orders_recorded=recorded)
