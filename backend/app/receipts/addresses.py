import os
import re
from secrets import token_hex
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.current_user import CurrentUser, get_current_user
from app.database import get_engine
from app.receipts.models import ReceiptForwardingAddress


router = APIRouter(prefix="/api/receipts", tags=["receipts"])

domain_label = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?")


class ForwardingAddressResponse(BaseModel):
    address: str


def get_inbound_domain() -> str | None:
    domain = os.getenv("RECEIPT_INBOUND_DOMAIN", "").strip().lower()
    labels = domain.split(".")
    # Leave 35 characters for the local part and the @ separator.
    if len(domain) > 219 or len(labels) < 2:
        return None
    if not all(domain_label.fullmatch(label) for label in labels):
        return None
    return domain


@router.post("/forwarding-address")
def get_or_create_forwarding_address(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    response: Response,
) -> ForwardingAddressResponse:
    domain = get_inbound_domain()
    if domain is None:
        raise HTTPException(status_code=503, detail="Receipt forwarding is not configured")

    statement = (
        insert(ReceiptForwardingAddress)
        .values(user_id=current_user.id, address_key=token_hex(16))
        .on_conflict_do_nothing(index_elements=[ReceiptForwardingAddress.user_id])
        .returning(ReceiptForwardingAddress.address_key)
    )
    with Session(get_engine()) as session, session.begin():
        key = session.scalar(statement)
        if key is None:
            key = session.scalar(
                select(ReceiptForwardingAddress.address_key).where(
                    ReceiptForwardingAddress.user_id == current_user.id
                )
            )
        if key is None:
            raise HTTPException(status_code=404, detail="Account not found")

    response.headers["Cache-Control"] = "no-store"
    return ForwardingAddressResponse(address=f"r-{key}@{domain}")
