from datetime import UTC, datetime, timedelta
from hashlib import sha256
import logging
from secrets import token_urlsafe
from typing import Annotated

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
    REVOKE_URL,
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


class GmailAuthorization(BaseModel):
    url: str


@router.get("/connection")
def connection_status(current_user: AuthenticatedUser, response: Response) -> GmailStatus:
    with Session(get_engine()) as session:
        record = session.get(GmailConnection, current_user.id)
        email = record.email if record and record.encrypted_refresh_token else None
    response.headers["Cache-Control"] = "no-store"
    return GmailStatus(configured=gmail_config() is not None, email=email)


@router.post("/connect")
def start_connection(current_user: AuthenticatedUser, response: Response) -> GmailAuthorization:
    config = gmail_config()
    if config is None:
        raise HTTPException(status_code=503, detail="Gmail is not configured.")
    state = token_urlsafe(32)
    verifier = token_urlsafe(48)
    pending = {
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
    response.headers["Cache-Control"] = "no-store"
    return GmailAuthorization(url=authorization_url(config, state, verifier))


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
        record.state_hash = None
        record.code_verifier = None
        record.state_expires_at = None
        if not code or not verifier:
            message = "Gmail permission was not granted. You can close this tab."
            status_code = 400
        else:
            try:
                record.email, record.encrypted_refresh_token = exchange_code(config, code, verifier)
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
