import os
import re
from secrets import compare_digest
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.security import HTTPBasic, HTTPBasicCredentials
from pydantic import BaseModel, EmailStr, Field, StringConstraints, ValidationError
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.database import get_engine
from app.models import User
from app.receipts.addresses import get_inbound_domain
from app.receipts.extract import extract_receipt
from app.receipts.models import ReceiptForwardingAddress, ReceiptImport


router = APIRouter(prefix="/api/receipts/webhooks", tags=["receipts"])
basic_auth = HTTPBasic(auto_error=False)
alias_pattern = re.compile(r"r-([0-9a-f]{32})")
MAX_WEBHOOK_BYTES = 2 * 1024 * 1024


class PostmarkSender(BaseModel):
    email: EmailStr = Field(alias="Email", max_length=254)


class PostmarkInbound(BaseModel):
    message_id: Annotated[str, StringConstraints(
        strip_whitespace=True, min_length=1, max_length=255, pattern=r"^[^\x00]+$"
    )] = Field(alias="MessageID")
    recipient: str = Field(alias="OriginalRecipient", max_length=254)
    sender: PostmarkSender = Field(alias="FromFull")
    subject: Annotated[str, StringConstraints(max_length=512, pattern=r"^[^\x00]*$")] = Field(
        default="", alias="Subject"
    )
    body: Annotated[str, StringConstraints(
        min_length=1, max_length=250_000, pattern=r"^[^\x00]+$"
    )] = Field(alias="TextBody")


class PostmarkReceiptResponse(BaseModel):
    status: Literal["received", "duplicate"]


def verify_postmark(
    credentials: Annotated[HTTPBasicCredentials | None, Depends(basic_auth)],
) -> None:
    secret = os.getenv("POSTMARK_INBOUND_SECRET", "").strip().encode("utf-8")
    if len(secret) < 32:
        raise HTTPException(status_code=503, detail="Inbound receipts are not configured")

    if credentials is not None:
        username_matches = compare_digest(credentials.username.encode("utf-8"), b"postmark")
        password_matches = compare_digest(credentials.password.encode("utf-8"), secret)
        if username_matches and password_matches:
            return

    raise HTTPException(
        status_code=401,
        detail="Invalid webhook credentials",
        headers={"WWW-Authenticate": "Basic"},
    )


def store_receipt(payload: PostmarkInbound) -> PostmarkReceiptResponse:
    configured_domain = get_inbound_domain()
    if configured_domain is None:
        raise HTTPException(status_code=503, detail="Receipt forwarding is not configured")

    local_part, _, domain = payload.recipient.strip().lower().rpartition("@")
    alias = alias_pattern.fullmatch(local_part)
    if alias is None or domain != configured_domain or not payload.body.strip():
        raise HTTPException(status_code=403, detail="Inbound message is not accepted")

    sender = str(payload.sender.email)
    account = (
        select(User.id)
        .join(ReceiptForwardingAddress, User.id == ReceiptForwardingAddress.user_id)
        .where(
            ReceiptForwardingAddress.address_key == alias.group(1),
            func.lower(User.email) == func.lower(sender),
        )
        .with_for_update(read=True, key_share=True, of=User)
    )
    with Session(get_engine()) as session, session.begin():
        user_id = session.scalar(account)
        if user_id is None:
            raise HTTPException(status_code=403, detail="Inbound message is not accepted")

        draft = extract_receipt(payload.subject, payload.body)
        statement = (
            insert(ReceiptImport)
            .values(
                user_id=user_id,
                provider_message_id=payload.message_id,
                sender_email=sender,
                subject=payload.subject,
                body_text=payload.body,
                status="needs_review",
                draft_data=draft.model_dump(mode="json"),
            )
            .on_conflict_do_nothing(
                index_elements=[ReceiptImport.user_id, ReceiptImport.provider_message_id]
            )
            .returning(ReceiptImport.id)
        )
        receipt_id = session.scalar(statement)

    return PostmarkReceiptResponse(status="received" if receipt_id is not None else "duplicate")


@router.post("/postmark", dependencies=[Depends(verify_postmark)])
async def receive_postmark(request: Request) -> PostmarkReceiptResponse:
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_WEBHOOK_BYTES:
            raise HTTPException(status_code=413, detail="Inbound message is too large")
        body.extend(chunk)

    try:
        payload = PostmarkInbound.model_validate_json(body)
    except ValidationError:
        raise HTTPException(status_code=422, detail="Invalid inbound email payload") from None

    return await run_in_threadpool(store_receipt, payload)
