from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.current_user import CurrentUser, get_current_user
from app.database import get_engine
from app.purchases.models import Purchase
from app.shipments.models import Shipment
from app.shipments.schemas import CreateShipmentRequest, ShipmentResponse


router = APIRouter(prefix="/api/purchases/{purchase_id}/shipments", tags=["shipments"])


def require_owned_purchase(
    session: Session, purchase_id: UUID, user_id: UUID, *, lock: bool = False
) -> None:
    statement = select(Purchase.id).where(
        Purchase.id == purchase_id, Purchase.user_id == user_id
    )
    if lock:
        statement = statement.with_for_update(read=True, key_share=True)

    if session.scalar(statement) is None:
        raise HTTPException(status_code=404, detail="Purchase not found")


@router.get("")
def list_shipments(
    purchase_id: UUID,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    response: Response,
) -> list[ShipmentResponse]:
    statement = (
        select(Shipment)
        .where(Shipment.purchase_id == purchase_id)
        .order_by(Shipment.created_at, Shipment.id)
    )

    with Session(get_engine()) as session:
        require_owned_purchase(session, purchase_id, current_user.id)
        shipments = [
            ShipmentResponse.model_validate(shipment)
            for shipment in session.scalars(statement)
        ]

    response.headers["Cache-Control"] = "no-store"
    return shipments


@router.post("", status_code=status.HTTP_201_CREATED)
def create_shipment(
    purchase_id: UUID,
    payload: CreateShipmentRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
) -> ShipmentResponse:
    with Session(get_engine()) as session, session.begin():
        require_owned_purchase(session, purchase_id, current_user.id, lock=True)
        shipment = Shipment(
            purchase_id=purchase_id,
            **payload.model_dump(exclude={"tracking_url"}),
            tracking_url=str(payload.tracking_url) if payload.tracking_url else None,
        )
        session.add(shipment)
        session.flush()
        return ShipmentResponse.model_validate(shipment)
