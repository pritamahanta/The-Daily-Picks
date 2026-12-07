from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, StrictBool
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.current_user import CurrentUser, get_current_user
from app.database import get_engine
from app.models import User
from app.purchases.models import Purchase
from app.purchases.schemas import CreatePurchaseRequest, PurchaseResponse
from app.purchases.service import add_purchase
from app.receipts.extract import ReceiptDraft, extract_receipt
from app.receipts.models import ReceiptImport


router = APIRouter(prefix="/api/receipts", tags=["receipts"])
PENDING_RECEIPT_STATUSES = ("received", "needs_review")


class ReceiptSummary(BaseModel):
    id: UUID
    sender_email: str
    from_gmail: bool
    subject: str
    status: Literal["received", "needs_review", "imported", "archived"]
    received_at: datetime


@router.get("/imports")
def list_receipts(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    response: Response,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    offset: Annotated[int, Query(ge=0, le=2_147_483_647)] = 0,
    pending_only: bool = False,
) -> list[ReceiptSummary]:
    statement = (
        select(
            ReceiptImport.id,
            ReceiptImport.sender_email,
            ReceiptImport.from_gmail,
            ReceiptImport.subject,
            ReceiptImport.status,
            ReceiptImport.received_at,
        )
        .where(ReceiptImport.user_id == current_user.id)
        .order_by(ReceiptImport.received_at.desc(), ReceiptImport.id.desc())
        .limit(limit)
        .offset(offset)
    )
    if pending_only:
        statement = statement.where(ReceiptImport.status.in_(PENDING_RECEIPT_STATUSES))

    with Session(get_engine()) as session:
        summaries = [
            ReceiptSummary.model_validate(row)
            for row in session.execute(statement).mappings()
        ]

    response.headers["Cache-Control"] = "no-store"
    return summaries


class ReceiptReviewCount(BaseModel):
    pending_count: int


@router.get("/review-count")
def count_receipts_to_review(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    response: Response,
) -> ReceiptReviewCount:
    statement = select(func.count()).select_from(ReceiptImport).where(
        ReceiptImport.user_id == current_user.id,
        ReceiptImport.status.in_(PENDING_RECEIPT_STATUSES),
    )
    with Session(get_engine()) as session:
        count = session.execute(statement).scalar_one()

    response.headers["Cache-Control"] = "no-store"
    return ReceiptReviewCount(pending_count=count)


class ReceiptExtraction(BaseModel):
    receipt_id: UUID
    status: Literal["needs_review"] = "needs_review"
    draft: ReceiptDraft
    body_text: str
    missing_fields: list[str]


def lock_owned_receipt(session: Session, receipt_id: UUID, user_id: UUID) -> ReceiptImport:
    receipt = session.scalar(
        select(ReceiptImport)
        .where(ReceiptImport.id == receipt_id, ReceiptImport.user_id == user_id)
        .with_for_update()
    )
    if receipt is None:
        raise HTTPException(status_code=404, detail="Receipt not found")
    return receipt


class ReceiptArchiveRequest(BaseModel):
    archived: StrictBool


@router.patch("/imports/{receipt_id}/archive", status_code=status.HTTP_204_NO_CONTENT)
def set_receipt_archive(
    receipt_id: UUID,
    payload: ReceiptArchiveRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    response: Response,
) -> None:
    with Session(get_engine()) as session, session.begin():
        receipt = lock_owned_receipt(session, receipt_id, current_user.id)
        if receipt.status == "imported":
            raise HTTPException(status_code=409, detail="This receipt has already been imported.")

        if payload.archived:
            receipt.status = "archived"
        elif receipt.status == "archived":
            receipt.status = "received" if receipt.draft_data is None else "needs_review"

    response.headers["Cache-Control"] = "no-store"


@router.post("/imports/{receipt_id}/extract")
def extract_receipt_draft(
    receipt_id: UUID,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    response: Response,
) -> ReceiptExtraction:
    with Session(get_engine()) as session, session.begin():
        receipt = lock_owned_receipt(session, receipt_id, current_user.id)
        if receipt.status == "imported":
            raise HTTPException(status_code=409, detail="This receipt has already been imported")

        if receipt.status == "archived":
            raise HTTPException(status_code=409, detail="Restore this receipt to review it.")

        body_text = receipt.body_text
        if receipt.draft_data is None:
            # Prepare receipts that arrived before automatic extraction was enabled.
            draft = extract_receipt(receipt.subject, body_text)
            receipt.draft_data = draft.model_dump(mode="json")
            receipt.status = "needs_review"
        else:
            draft = ReceiptDraft.model_validate(receipt.draft_data)
        missing = [
            field for field in ("store_name", "purchased_on", "currency", "total_minor")
            if getattr(draft, field) is None
        ]

    response.headers["Cache-Control"] = "no-store"
    return ReceiptExtraction(
        receipt_id=receipt_id, draft=draft, body_text=body_text, missing_fields=missing
    )


def find_matching_purchase(
    session: Session, user_id: UUID, payload: CreatePurchaseRequest
) -> Purchase | None:
    if payload.order_number is None:
        return None

    # Serialize approvals for this account before looking for an existing purchase.
    session.execute(select(User.id).where(User.id == user_id).with_for_update(key_share=True))
    matches = session.scalars(
        select(Purchase)
        .where(
            Purchase.user_id == user_id,
            func.lower(Purchase.store_name) == func.lower(payload.store_name),
            func.lower(Purchase.order_number) == func.lower(payload.order_number),
        )
        .options(selectinload(Purchase.items))
        .limit(2)
    ).all()
    if not matches:
        return None
    if len(matches) > 1:
        raise HTTPException(status_code=409, detail="Multiple purchases match this store and order number.")

    purchase = matches[0]
    if (
        purchase.purchased_on != payload.purchased_on
        or purchase.currency != payload.currency
        or purchase.total_minor != payload.total_minor
    ):
        raise HTTPException(
            status_code=409,
            detail="A purchase with this store and order number has a different date, currency, or total. Check your purchase history.",
        )

    if payload.items and [item.model_dump() for item in payload.items] != [
        {
            "name": item.name,
            "variant": item.variant,
            "quantity": item.quantity,
            "unit_price_minor": item.unit_price_minor,
        }
        for item in purchase.items
    ]:
        raise HTTPException(
            status_code=409,
            detail="A purchase with this store and order number has different line items. Check your purchase history.",
        )

    return purchase


@router.post(
    "/imports/{receipt_id}/approve",
    status_code=status.HTTP_201_CREATED,
    responses={200: {"model": PurchaseResponse, "description": "Existing purchase linked or receipt already approved"}},
)
def approve_receipt(
    receipt_id: UUID,
    payload: CreatePurchaseRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    response: Response,
) -> PurchaseResponse:
    response.headers["Cache-Control"] = "no-store"
    with Session(get_engine()) as session, session.begin():
        receipt = lock_owned_receipt(session, receipt_id, current_user.id)
        if receipt.status == "imported":
            purchase = session.scalar(
                select(Purchase)
                .where(Purchase.id == receipt.purchase_id, Purchase.user_id == current_user.id)
                .options(selectinload(Purchase.items))
            )
            if purchase is None:
                raise HTTPException(status_code=409, detail="The imported purchase is unavailable")
            response.status_code = status.HTTP_200_OK
            return PurchaseResponse.model_validate(purchase)

        if receipt.status == "archived":
            raise HTTPException(status_code=409, detail="Restore this receipt before importing it.")

        if receipt.status != "needs_review":
            raise HTTPException(status_code=409, detail="Extract the receipt for review before approving")

        purchase = find_matching_purchase(session, current_user.id, payload)
        if purchase is None:
            purchase = add_purchase(session, current_user.id, payload)
            purchase.from_gmail = receipt.from_gmail
        else:
            response.status_code = status.HTTP_200_OK

        receipt.purchase_id = purchase.id
        receipt.status = "imported"
        return PurchaseResponse.model_validate(purchase)
