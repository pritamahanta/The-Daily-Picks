from datetime import UTC, datetime, timedelta
from hashlib import sha256
import logging
from secrets import token_urlsafe
from typing import Annotated, Literal
from uuid import UUID, uuid4

from cryptography.fernet import InvalidToken
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.responses import PlainTextResponse
import httpx2 as httpx
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.current_user import CurrentUser, get_current_user
from app.database import get_engine
from app.gmail.models import GmailConnection
from app.gmail.oauth import (
    GOOGLE_TIMEOUT,
    READ_SCOPE,
    REVOKE_URL,
    SEND_SCOPE,
    GmailOAuthError,
    authorization_url,
    exchange_code,
    gmail_config,
)


router = APIRouter(prefix="/api/gmail", tags=["gmail"])
logger = logging.getLogger(__name__)
AuthenticatedUser = Annotated[CurrentUser, Depends(get_current_user)]


class GmailStatus(BaseModel):
    configured: bool
    email: str | None
    can_import: bool
    can_send: bool
    receipt_sync_enabled: bool
    order_update_sync_enabled: bool
    last_receipt_sync_at: datetime | None
    last_receipt_sync_succeeded: bool | None


class GmailAuthorization(BaseModel):
    url: str


class ReceiptSyncPreference(BaseModel):
    enabled: bool


@router.get("/connection")
def connection_status(current_user: AuthenticatedUser, response: Response) -> GmailStatus:
    response.headers["Cache-Control"] = "no-store"
    return gmail_status_for_user(current_user.id)


def gmail_status_for_user(user_id: UUID) -> GmailStatus:
    with Session(get_engine()) as session:
        record = session.get(GmailConnection, user_id)
        result = GmailStatus(
            configured=gmail_config() is not None,
            email=record.email if record and record.encrypted_refresh_token else None,
            can_import=bool(record and record.has_scope(READ_SCOPE)),
            can_send=bool(record and record.has_scope(SEND_SCOPE)),
            receipt_sync_enabled=bool(record and record.receipt_sync_token and record.has_scope(READ_SCOPE)),
            order_update_sync_enabled=bool(
                record and record.receipt_sync_token and record.order_update_sync_token and record.has_scope(READ_SCOPE)
            ),
            last_receipt_sync_at=record.last_receipt_sync_at if record else None,
            last_receipt_sync_succeeded=record.last_receipt_sync_succeeded if record else None,
        )
    return result


@router.put("/receipt-sync")
def set_receipt_sync(
    preference: ReceiptSyncPreference, current_user: AuthenticatedUser, response: Response,
) -> ReceiptSyncPreference:
    if preference.enabled and gmail_config() is None:
        raise HTTPException(status_code=503, detail="Gmail is not configured.")
    with Session(get_engine()) as session, session.begin():
        record = session.get(GmailConnection, current_user.id, with_for_update=True)
        if preference.enabled and (record is None or not record.email or not record.has_scope(READ_SCOPE)):
            raise HTTPException(status_code=409, detail="Allow Gmail receipt access before enabling sync.")
        if record is not None:
            if preference.enabled:
                record.receipt_sync_token = record.receipt_sync_token or uuid4()
            else:
                record.receipt_sync_token = None
                record.order_update_sync_token = None
                record.last_receipt_sync_at = None
                record.last_receipt_sync_succeeded = None
    response.headers["Cache-Control"] = "no-store"
    return preference


@router.put("/order-update-sync")
def set_order_update_sync(
    preference: ReceiptSyncPreference, current_user: AuthenticatedUser, response: Response,
) -> ReceiptSyncPreference:
    if preference.enabled and gmail_config() is None:
        raise HTTPException(status_code=503, detail="Gmail is not configured.")
    with Session(get_engine()) as session, session.begin():
        record = session.get(GmailConnection, current_user.id, with_for_update=True)
        if preference.enabled and (
            record is None or not record.email or not record.receipt_sync_token or not record.has_scope(READ_SCOPE)
        ):
            raise HTTPException(status_code=409, detail="Enable automatic receipt sync before enabling order updates.")
        if record is not None:
            record.order_update_sync_token = (record.order_update_sync_token or uuid4()) if preference.enabled else None
    response.headers["Cache-Control"] = "no-store"
    return preference


@router.post("/connect")
def start_connection(
    current_user: AuthenticatedUser,
    response: Response,
    purpose: Literal["send", "receipts"] = "send",
) -> GmailAuthorization:
    config = gmail_config()
    if config is None:
        raise HTTPException(status_code=503, detail="Gmail is not configured.")
    state = token_urlsafe(32)
    verifier = token_urlsafe(48)
    scope = READ_SCOPE if purpose == "receipts" else SEND_SCOPE
    pending = {
        "pending_scope": scope,
        "state_hash": sha256(state.encode()).hexdigest(),
        "code_verifier": verifier,
        "state_expires_at": datetime.now(UTC) + timedelta(minutes=10),
    }
    statement = (
        insert(GmailConnection).values(user_id=current_user.id, **pending)
        .on_conflict_do_update(index_elements=[GmailConnection.user_id], set_=pending)
    )
    with Session(get_engine()) as session, session.begin():
        session.execute(statement)
        linked_email = session.scalar(
            select(GmailConnection.email).where(GmailConnection.user_id == current_user.id)
        )
    response.headers["Cache-Control"] = "no-store"
    return GmailAuthorization(url=authorization_url(config, state, verifier, scope, linked_email))


@router.get("/callback", response_class=PlainTextResponse)
def complete_connection(
    state: Annotated[str, Query(min_length=1, max_length=100)],
    code: Annotated[str | None, Query(max_length=4096)] = None,
) -> PlainTextResponse:
    config = gmail_config()
    if config is None:
        raise HTTPException(status_code=503, detail="Gmail is not configured.")

    statement = select(GmailConnection).where(
        GmailConnection.state_hash == sha256(state.encode()).hexdigest()
    ).with_for_update()
    with Session(get_engine()) as session, session.begin():
        record = session.scalar(statement)
        if record is None or record.state_expires_at is None or record.state_expires_at < datetime.now(UTC):
            raise HTTPException(status_code=400, detail="This Gmail connection link has expired. Start again in the app.")
        verifier = record.code_verifier
        scope = record.pending_scope or SEND_SCOPE
        required_scopes = set((record.granted_scopes or "").split()) | {scope}
        record.pending_scope = None
        record.state_hash = None
        record.code_verifier = None
        record.state_expires_at = None
        if not code or not verifier:
            message = "Gmail permission was not granted. You can close this tab."
            status_code = 400
        else:
            try:
                email, token, scopes = exchange_code(config, code, verifier, required_scopes)
                if record.email and record.email.casefold() != email.casefold():
                    raise GmailOAuthError
                record.email = email
                record.encrypted_refresh_token = token
                record.granted_scopes = scopes
                if scope == READ_SCOPE and record.has_scope(READ_SCOPE):
                    record.receipt_sync_token = record.receipt_sync_token or uuid4()
                    record.order_update_sync_token = record.order_update_sync_token or uuid4()
            except GmailOAuthError:
                logger.warning("Gmail authorization exchange failed")
                message = "Could not connect Gmail. Close this tab and start again in the app."
                status_code = 502
            else:
                message = "Gmail connected. Close this tab and return to The Daily Picks."
                status_code = 200

    return PlainTextResponse(message, status_code=status_code, headers={
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
    })


@router.post("/disconnect", status_code=204)
def disconnect(current_user: AuthenticatedUser) -> None:
    with Session(get_engine()) as session, session.begin():
        record = session.get(GmailConnection, current_user.id, with_for_update=True)
        if record is None:
            return
        encrypted_token = record.encrypted_refresh_token
        session.delete(record)

    config = gmail_config()
    if config and encrypted_token:
        try:
            refresh_token = config.cipher.decrypt(encrypted_token.encode()).decode()
            response = httpx.post(REVOKE_URL, data={"token": refresh_token}, timeout=GOOGLE_TIMEOUT)
            response.raise_for_status()
        except (InvalidToken, httpx.HTTPError):
            logger.warning("Could not revoke the disconnected Gmail grant")
