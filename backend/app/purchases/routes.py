from calendar import monthrange
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.current_user import CurrentUser, get_current_user
from app.database import get_engine
from app.purchases.models import Purchase, PurchaseItem
from app.purchases.schemas import (
    CreatePurchaseRequest,
    CurrencySpending,
    MonthlySpendingResponse,
    PurchaseResponse,
)
from app.refunds.models import Refund


router = APIRouter(prefix="/api/purchases", tags=["purchases"])


@router.post("", status_code=status.HTTP_201_CREATED)
def create_purchase(
    payload: CreatePurchaseRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
) -> PurchaseResponse:
    purchase = Purchase(
        user_id=current_user.id,
        **payload.model_dump(exclude={"items"}),
        items=[
            PurchaseItem(position=position, **item.model_dump())
            for position, item in enumerate(payload.items, start=1)
        ],
    )

    with Session(get_engine()) as session, session.begin():
        session.add(purchase)
        session.flush()
        return PurchaseResponse.model_validate(purchase)


@router.get("")
def list_purchases(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    response: Response,
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
    offset: Annotated[int, Query(ge=0, le=2_147_483_647)] = 0,
) -> list[PurchaseResponse]:
    statement = (
        select(Purchase)
        .where(Purchase.user_id == current_user.id)
        .options(selectinload(Purchase.items))
        .order_by(Purchase.purchased_on.desc(), Purchase.created_at.desc(), Purchase.id.desc())
        .limit(limit)
        .offset(offset)
    )

    with Session(get_engine()) as session:
        purchases = [
            PurchaseResponse.model_validate(purchase)
            for purchase in session.scalars(statement)
        ]

    response.headers["Cache-Control"] = "no-store"
    return purchases


@router.get("/spending")
def get_monthly_spending(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    response: Response,
    month: Annotated[str, Query(pattern=r"^[0-9]{4}-(0[1-9]|1[0-2])$")],
) -> MonthlySpendingResponse:
    try:
        first_day = date.fromisoformat(f"{month}-01")
    except ValueError as error:
        raise HTTPException(status_code=422, detail="Enter a valid month in YYYY-MM format") from error

    last_day = first_day.replace(day=monthrange(first_day.year, first_day.month)[1])
    month_purchases = (
        select(Purchase.id, Purchase.currency, Purchase.total_minor)
        .where(
            Purchase.user_id == current_user.id,
            Purchase.purchased_on.between(first_day, last_day),
        )
        .cte("month_purchases")
    )
    # Reduce refunds to one row per purchase before summing purchase totals.
    refunds_by_purchase = (
        select(Refund.purchase_id, func.sum(Refund.amount_minor).label("refunded_minor"))
        .join(month_purchases, Refund.purchase_id == month_purchases.c.id)
        .where(Refund.status == "confirmed")
        .group_by(Refund.purchase_id)
        .subquery()
    )
    paid = func.sum(month_purchases.c.total_minor)
    refunded = func.coalesce(func.sum(refunds_by_purchase.c.refunded_minor), 0)
    statement = (
        select(
            month_purchases.c.currency,
            paid.label("total_paid_minor"),
            refunded.label("total_refunded_minor"),
            (paid - refunded).label("net_spent_minor"),
            func.count().label("purchase_count"),
        )
        .select_from(month_purchases)
        .outerjoin(refunds_by_purchase, refunds_by_purchase.c.purchase_id == month_purchases.c.id)
        .group_by(month_purchases.c.currency)
        .order_by(month_purchases.c.currency)
    )

    with Session(get_engine()) as session:
        totals = [
            CurrencySpending(
                currency=row.currency,
                total_paid_minor=str(row.total_paid_minor),
                total_refunded_minor=str(row.total_refunded_minor),
                net_spent_minor=str(row.net_spent_minor),
                purchase_count=row.purchase_count,
            )
            for row in session.execute(statement)
        ]

    response.headers["Cache-Control"] = "no-store"
    return MonthlySpendingResponse(month=month, totals=totals)
