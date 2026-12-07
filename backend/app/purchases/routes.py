from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.current_user import CurrentUser, get_current_user
from app.database import get_engine
from app.purchases.models import Purchase, PurchaseItem
from app.purchases.schemas import CreatePurchaseRequest, PurchaseResponse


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
