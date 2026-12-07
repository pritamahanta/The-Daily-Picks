from datetime import date, datetime
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    HttpUrl,
    StringConstraints,
    field_serializer,
    field_validator,
    model_validator,
)


ShipmentStatus = Literal["pending", "shipped", "delivered"]
TrackingText = Annotated[str, StringConstraints(
    strip_whitespace=True, min_length=1, max_length=120, pattern=r"^[^\x00]+$"
)]


class ShipmentDetails(BaseModel):
    model_config = ConfigDict(extra="forbid")

    carrier: TrackingText | None = None
    tracking_number: TrackingText | None = None
    tracking_url: HttpUrl | None = None
    expected_delivery_on: date | None = None
    shipped_on: date | None = None
    delivered_on: date | None = None

    @field_validator("tracking_url")
    @classmethod
    def validate_tracking_url(cls, url: HttpUrl | None) -> HttpUrl | None:
        if url is None:
            return None
        if not url.host or url.username is not None or url.password is not None:
            raise ValueError("Enter a tracking URL with a host and without credentials")
        if len(str(url)) > 2048:
            raise ValueError("Tracking URL must be at most 2048 characters")
        return url

    @field_serializer("tracking_url")
    def serialize_tracking_url(self, url: HttpUrl | None) -> str | None:
        return str(url) if url is not None else None


class CreateShipmentRequest(ShipmentDetails):
    status: ShipmentStatus = "pending"

    @model_validator(mode="after")
    def validate_dates(self) -> Self:
        if self.delivered_on is not None and self.status != "delivered":
            raise ValueError("A delivery date requires delivered status")
        if self.shipped_on is not None and self.status == "pending":
            raise ValueError("A shipping date requires shipped or delivered status")
        if self.shipped_on and self.delivered_on and self.delivered_on < self.shipped_on:
            raise ValueError("The delivery date cannot be before the shipping date")
        return self


class UpdateShipmentRequest(ShipmentDetails):
    status: ShipmentStatus | None = None

    @field_validator("status")
    @classmethod
    def validate_status(cls, status: ShipmentStatus | None) -> ShipmentStatus:
        if status is None:
            raise ValueError("Omit status to keep it unchanged")
        return status


class ShipmentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    purchase_id: UUID
    status: ShipmentStatus
    carrier: str | None
    tracking_number: str | None
    tracking_url: str | None
    expected_delivery_on: date | None
    shipped_on: date | None
    delivered_on: date | None
    created_at: datetime
