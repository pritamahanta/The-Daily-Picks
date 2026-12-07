from base64 import urlsafe_b64encode
from email.message import EmailMessage
from hashlib import sha256
from typing import Annotated, Literal
from uuid import UUID

from cryptography.fernet import InvalidToken
from fastapi import APIRouter, HTTPException, Response
import httpx2 as httpx
from pydantic import BaseModel, ConfigDict, EmailStr, StringConstraints
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.database import get_engine
from app.gmail.models import GmailConnection, GmailSendAttempt
from app.gmail.oauth import GOOGLE_TIMEOUT, SEND_SCOPE, TOKEN_URL, GmailConfig, gmail_config
from app.gmail.routes import AuthenticatedUser


router = APIRouter(prefix="/api/gmail", tags=["gmail"])
SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"


class GmailSendRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    request_id: UUID
    sender: EmailStr
    recipient: EmailStr
    subject: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=240, pattern=r"^[^\x00-\x1f\x7f]+$")]
    body: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=10000, pattern=r"^[^\x00]+$")]


class GmailSendResult(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    status: Literal["pending", "sent", "failed", "unknown"]
    gmail_message_id: str | None = None


def deliver_message(payload: GmailSendRequest, config: GmailConfig, encrypted_token: str) -> GmailSendResult:
    try:
        refresh_token = config.cipher.decrypt(encrypted_token.encode()).decode()
        token_response = httpx.post(TOKEN_URL, data={
            "client_id": config.client_id,
            "client_secret": config.client_secret,
            "grant_type": "refresh_token",
            "refresh_token": refresh_token,
        }, timeout=GOOGLE_TIMEOUT)
        token_response.raise_for_status()
        access_token = token_response.json()["access_token"]
    except (InvalidToken, httpx.HTTPError, KeyError, TypeError, ValueError):
        return GmailSendResult(status="failed")

    message = EmailMessage()
    message["From"] = payload.sender
    message["To"] = payload.recipient
    message["Subject"] = payload.subject
    message.set_content(payload.body)
    raw = urlsafe_b64encode(message.as_bytes()).decode()
    try:
        sent = httpx.post(
            SEND_URL,
            json={"raw": raw},
            headers={"Authorization": f"Bearer {access_token}"},
            timeout=GOOGLE_TIMEOUT,
        )
        if 400 <= sent.status_code < 500 and sent.status_code != 408:
            return GmailSendResult(status="failed")
        sent.raise_for_status()
        message_id = sent.json()["id"]
        if isinstance(message_id, str) and 0 < len(message_id) <= 128:
            return GmailSendResult(status="sent", gmail_message_id=message_id)
    except (httpx.HTTPError, KeyError, TypeError, ValueError):
        pass
    return GmailSendResult(status="unknown")


@router.get("/send/{request_id}")
def send_status(request_id: UUID, current_user: AuthenticatedUser, response: Response) -> GmailSendResult:
    with Session(get_engine()) as session:
        attempt = session.get(GmailSendAttempt, (current_user.id, request_id))
        if attempt is None:
            raise HTTPException(status_code=404, detail="No send attempt was recorded.")
        result = GmailSendResult.model_validate(attempt)
    response.headers["Cache-Control"] = "no-store"
    return result


@router.post("/send")
def send_email(
    payload: GmailSendRequest,
    current_user: AuthenticatedUser,
    response: Response,
) -> GmailSendResult:
    response.headers["Cache-Control"] = "no-store"
    user_id = current_user.id
    attempt_id = (user_id, payload.request_id)
    fingerprint = sha256(payload.model_dump_json().encode()).hexdigest()

    with Session(get_engine()) as session, session.begin():
        connection = session.get(GmailConnection, user_id, with_for_update=True)
        existing = session.get(GmailSendAttempt, attempt_id)
        if existing is not None:
            if existing.fingerprint != fingerprint:
                raise HTTPException(status_code=409, detail="This send request already has different email details.")
            return GmailSendResult.model_validate(existing)
        config = gmail_config()
        if config is None:
            raise HTTPException(status_code=503, detail="Gmail is not configured.")
        if connection is None or connection.email != payload.sender or not connection.has_scope(SEND_SCOPE):
            raise HTTPException(status_code=409, detail="Check which Gmail account is connected before sending.")
        encrypted_token = connection.encrypted_refresh_token
        session.execute(insert(GmailSendAttempt).values(
            user_id=user_id,
            request_id=payload.request_id,
            fingerprint=fingerprint,
            status="pending",
        ))

    result = deliver_message(payload, config, encrypted_token)
    with Session(get_engine()) as session, session.begin():
        attempt = session.get(GmailSendAttempt, attempt_id)
        if attempt is not None:
            attempt.status = result.status
            attempt.gmail_message_id = result.gmail_message_id
    return result
