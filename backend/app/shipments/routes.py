from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from fastapi.exceptions import RequestValidationError
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.current_user import CurrentUser, get_current_user
from app.database import get_engine
from app.purchases.models import Purchase
from app.shipments.models import Shipment
from app.shipments.schemas import CreateShipmentRequest, ShipmentResponse, UpdateShipmentRequest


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
        shipment = Shipment(purchase_id=purchase_id, **payload.model_dump())
        session.add(shipment)
        session.flush()
        return ShipmentResponse.model_validate(shipment)


@router.patch("/{shipment_id}")
def update_shipment(
    purchase_id: UUID,
    shipment_id: UUID,
    payload: UpdateShipmentRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
) -> ShipmentResponse:
    statement = (
        select(Shipment)
        .join(Purchase, Shipment.purchase_id == Purchase.id)
        .where(
            Shipment.id == shipment_id,
            Purchase.id == purchase_id,
            Purchase.user_id == current_user.id,
        )
        .with_for_update(of=Shipment)
    )

    with Session(get_engine()) as session, session.begin():
        shipment = session.scalar(statement)
        if shipment is None:
            raise HTTPException(status_code=404, detail="Shipment not found")

        changes = payload.model_dump(exclude_unset=True)
        current = {
            field: getattr(shipment, field)
            for field in CreateShipmentRequest.model_fields
        }
        try:
            updated = CreateShipmentRequest.model_validate(current | changes)
        except ValidationError as error:
            details = [
                {**issue, "loc": ("body", *issue["loc"])}
                for issue in error.errors(include_input=False)
            ]
            raise RequestValidationError(details) from error

        for field, value in updated.model_dump(include=set(changes)).items():
            setattr(shipment, field, value)

        session.flush()
        return ShipmentResponse.model_validate(shipment)
