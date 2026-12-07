from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.current_user import CurrentUser, get_current_user
from app.database import get_engine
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
