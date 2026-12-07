from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.current_user import CurrentUser, get_current_user
from app.database import get_engine
from app.purchases.models import Purchase
from app.refunds.models import Refund
from app.refunds.schemas import CreateRefundRequest, RefundResponse


router = APIRouter(prefix="/api/purchases/{purchase_id}/refunds", tags=["refunds"])


def require_purchase(
    session: Session, purchase_id: UUID, user_id: UUID, *, lock: bool = False
) -> Purchase:
    statement = select(Purchase).where(Purchase.id == purchase_id, Purchase.user_id == user_id)
    if lock:
        # Serialize refund writes against the same purchase before checking its balance.
        statement = statement.with_for_update()

    purchase = session.scalar(statement)
    if purchase is None:
        raise HTTPException(status_code=404, detail="Purchase not found")
    return purchase


@router.get("")
def list_refunds(
    purchase_id: UUID,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    response: Response,
) -> list[RefundResponse]:
    statement = (
        select(Refund)
        .where(Refund.purchase_id == purchase_id)
        .order_by(Refund.created_at, Refund.id)
    )
    with Session(get_engine()) as session:
        require_purchase(session, purchase_id, current_user.id)
        refunds = [
            RefundResponse.model_validate(refund)
            for refund in session.scalars(statement)
        ]

    response.headers["Cache-Control"] = "no-store"
    return refunds


@router.post("", status_code=status.HTTP_201_CREATED)
def create_refund(
    purchase_id: UUID,
    payload: CreateRefundRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
) -> RefundResponse:
    with Session(get_engine()) as session, session.begin():
        purchase = require_purchase(session, purchase_id, current_user.id, lock=True)
        confirmed = 0
        if payload.status == "confirmed":
            confirmed = session.scalar(
                select(func.coalesce(func.sum(Refund.amount_minor), 0)).where(
                    Refund.purchase_id == purchase_id,
                    Refund.status == "confirmed",
                )
            )

        if confirmed + payload.amount_minor > purchase.total_minor:
            raise HTTPException(status_code=409, detail="Refunds cannot exceed the purchase total")

        refund = Refund(purchase_id=purchase_id, **payload.model_dump())
        session.add(refund)
        session.flush()
        return RefundResponse.model_validate(refund)
