from calendar import monthrange
from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.current_user import CurrentUser, get_current_user
from app.database import get_engine
from app.purchases.models import Purchase
from app.purchases.schemas import (
    ActivePurchaseResponse,
    CreatePurchaseRequest,
    CurrencySpending,
    MonthlySpendingResponse,
    PurchaseResponse,
)
from app.purchases.service import add_purchase
from app.refunds.models import Refund
from app.shipments.models import Shipment


router = APIRouter(prefix="/api/purchases", tags=["purchases"])
_RECENT_FIRST = (Purchase.purchased_on.desc(), Purchase.created_at.desc(), Purchase.id.desc())
_OPEN_SHIPMENT = Shipment.status.in_(("pending", "shipped"))
_PENDING_REFUND = Refund.status == "pending"


def has_active_updates():
    return or_(
        select(Shipment.id).where(Shipment.purchase_id == Purchase.id, _OPEN_SHIPMENT).exists(),
        select(Refund.id).where(Refund.purchase_id == Purchase.id, _PENDING_REFUND).exists(),
    )


def has_delivery():
    return select(Shipment.id).where(
        Shipment.purchase_id == Purchase.id, Shipment.status == "delivered",
    ).exists()


def is_fully_refunded():
    refunded = select(func.sum(Refund.amount_minor)).where(
        Refund.purchase_id == Purchase.id, Refund.status == "confirmed",
    ).scalar_subquery()
    return func.coalesce(refunded, 0) >= func.greatest(Purchase.total_minor, 1)


def is_completed():
    return has_delivery() & ~has_active_updates() & ~is_fully_refunded()


@router.post("", status_code=status.HTTP_201_CREATED)
def create_purchase(
    payload: CreatePurchaseRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
) -> PurchaseResponse:
    with Session(get_engine()) as session, session.begin():
        purchase = add_purchase(session, current_user.id, payload)
        return PurchaseResponse.model_validate(purchase)



@router.get("")
def list_purchases(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    response: Response,
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
    offset: Annotated[int, Query(ge=0, le=2_147_483_647)] = 0,
    completed_only: bool = False,
) -> list[PurchaseResponse]:
    response.headers["Cache-Control"] = "no-store"
    return purchases_for_user(current_user.id, limit, offset, completed_only=completed_only)


def purchases_for_user(
    user_id: UUID, limit: int, offset: int, *, completed_only: bool,
) -> list[PurchaseResponse]:
    statement = (
        select(Purchase)
        .where(Purchase.user_id == user_id)
        .options(selectinload(Purchase.items))
        .order_by(*_RECENT_FIRST)
        .limit(limit)
        .offset(offset)
    )
    if completed_only:
        statement = statement.where(is_completed())

    with Session(get_engine()) as session:
        return [PurchaseResponse.model_validate(purchase) for purchase in session.scalars(statement)]


@router.get("/active")
def list_active_purchases(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    response: Response,
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
    offset: Annotated[int, Query(ge=0, le=2_147_483_647)] = 0,
) -> list[ActivePurchaseResponse]:
    response.headers["Cache-Control"] = "no-store"
    return active_purchases_for_user(current_user.id, limit, offset)


def is_active():
    return or_(has_active_updates(), ~has_delivery() & ~is_fully_refunded())


def active_purchases_for_user(user_id: UUID, limit: int, offset: int) -> list[ActivePurchaseResponse]:
    page = (
        select(Purchase.id)
        .where(
            Purchase.user_id == user_id,
            is_active(),
        )
        .order_by(*_RECENT_FIRST)
        .limit(limit)
        .offset(offset)
        .cte("active_purchase_page")
    )
    shipments = (
        select(
            Shipment.purchase_id,
            func.count().filter(Shipment.status == "pending").label("pending"),
            func.count().filter(Shipment.status == "shipped").label("shipped"),
            func.count().filter(Shipment.status == "delivered").label("delivered"),
            func.min(Shipment.expected_delivery_on).filter(_OPEN_SHIPMENT).label("earliest_delivery"),
            func.max(Shipment.expected_delivery_on).filter(_OPEN_SHIPMENT).label("latest_delivery"),
            func.count().filter(_OPEN_SHIPMENT, Shipment.expected_delivery_on.is_(None)).label("missing_dates"),
        )
        .join(page, page.c.id == Shipment.purchase_id)
        .group_by(Shipment.purchase_id)
        .subquery()
    )
    refunds = (
        select(Refund.purchase_id, func.count().label("pending"))
        .join(page, page.c.id == Refund.purchase_id)
        .where(_PENDING_REFUND)
        .group_by(Refund.purchase_id)
        .subquery()
    )
    statement = (
        select(
            Purchase,
            func.coalesce(shipments.c.pending, 0),
            func.coalesce(shipments.c.shipped, 0),
            func.coalesce(shipments.c.delivered, 0),
            shipments.c.earliest_delivery,
            shipments.c.latest_delivery,
            func.coalesce(shipments.c.missing_dates, 0),
            func.coalesce(refunds.c.pending, 0),
        )
        .join(page, page.c.id == Purchase.id)
        .outerjoin(shipments, shipments.c.purchase_id == Purchase.id)
        .outerjoin(refunds, refunds.c.purchase_id == Purchase.id)
        .options(selectinload(Purchase.items))
        .order_by(*_RECENT_FIRST)
    )
    with Session(get_engine()) as session:
        purchases = [
            ActivePurchaseResponse(
                **PurchaseResponse.model_validate(purchase).model_dump(),
                pending_shipments=pending,
                shipped_shipments=shipped,
                delivered_shipments=delivered,
                earliest_expected_delivery_on=eta,
                expected_completion_on=latest if not missing_dates and not refund_count else None,
                pending_refunds=refund_count,
            )
            for purchase, pending, shipped, delivered, eta, latest, missing_dates, refund_count in session.execute(statement)
        ]
    return purchases


@router.get("/spending")
def get_monthly_spending(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    response: Response,
    month: Annotated[str, Query(pattern=r"^[0-9]{4}-(0[1-9]|1[0-2])$")],
    completed_only: bool = False,
) -> MonthlySpendingResponse:
    response.headers["Cache-Control"] = "no-store"
    return monthly_spending_for_user(current_user.id, month, completed_only=completed_only)


def monthly_spending_for_user(user_id: UUID, month: str, *, completed_only: bool) -> MonthlySpendingResponse:
    try:
        first_day = date.fromisoformat(f"{month}-01")
    except ValueError as error:
        raise HTTPException(status_code=422, detail="Enter a valid month in YYYY-MM format") from error

    last_day = first_day.replace(day=monthrange(first_day.year, first_day.month)[1])
    month_purchases = (
        select(Purchase.id, Purchase.currency, Purchase.total_minor)
        .where(
            Purchase.user_id == user_id,
            Purchase.purchased_on.between(first_day, last_day),
        )
    )
    if completed_only:
        month_purchases = month_purchases.where(is_completed())
    month_purchases = month_purchases.cte("month_purchases")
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

    return MonthlySpendingResponse(month=month, totals=totals)
