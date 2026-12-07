from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.current_user import CurrentUser, get_current_user
from app.database import get_engine
from app.receipts.extract import ReceiptDraft, extract_receipt
from app.receipts.models import ReceiptImport


router = APIRouter(prefix="/api/receipts", tags=["receipts"])


class ReceiptSummary(BaseModel):
    id: UUID
    sender_email: str
    subject: str
    status: Literal["received", "needs_review", "imported"]
    received_at: datetime


@router.get("/imports")
def list_receipts(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    response: Response,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0, le=2_147_483_647)] = 0,
) -> list[ReceiptSummary]:
    statement = (
        select(
            ReceiptImport.id,
            ReceiptImport.sender_email,
            ReceiptImport.subject,
            ReceiptImport.status,
            ReceiptImport.received_at,
        )
        .where(ReceiptImport.user_id == current_user.id)
        .order_by(ReceiptImport.received_at.desc(), ReceiptImport.id.desc())
        .limit(limit)
        .offset(offset)
    )

    with Session(get_engine()) as session:
        summaries = [
            ReceiptSummary.model_validate(row)
            for row in session.execute(statement).mappings()
        ]

    response.headers["Cache-Control"] = "no-store"
    return summaries


class ReceiptExtraction(BaseModel):
    receipt_id: UUID
    status: Literal["needs_review"] = "needs_review"
    draft: ReceiptDraft
    missing_fields: list[str]


@router.post("/imports/{receipt_id}/extract")
def extract_receipt_draft(
    receipt_id: UUID,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    response: Response,
) -> ReceiptExtraction:
    statement = (
        select(ReceiptImport)
        .where(ReceiptImport.id == receipt_id, ReceiptImport.user_id == current_user.id)
        .with_for_update()
    )
    with Session(get_engine()) as session, session.begin():
        receipt = session.scalar(statement)
        if receipt is None:
            raise HTTPException(status_code=404, detail="Receipt not found")
        if receipt.status == "imported":
            raise HTTPException(status_code=409, detail="This receipt has already been imported")

        draft = extract_receipt(receipt.subject, receipt.body_text)
        missing = [
            field for field in ("store_name", "purchased_on", "currency", "total_minor")
            if getattr(draft, field) is None
        ]
        receipt.status = "needs_review"

    response.headers["Cache-Control"] = "no-store"
    return ReceiptExtraction(receipt_id=receipt_id, draft=draft, missing_fields=missing)
