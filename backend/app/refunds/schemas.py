from datetime import date, datetime
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.purchases.schemas import MinorAmount


RefundStatus = Literal["pending", "confirmed", "cancelled"]
RefundReference = Annotated[str, StringConstraints(
    strip_whitespace=True, min_length=1, max_length=120, pattern=r"^[^\x00]+$"
)]


class RefundStatusFields(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: RefundStatus = "pending"
    refunded_on: date | None = None

    @model_validator(mode="after")
    def validate_confirmation(self) -> Self:
        if self.status == "confirmed" and self.refunded_on is None:
            raise ValueError("A confirmed refund requires a refund date")
        if self.status != "confirmed" and self.refunded_on is not None:
            raise ValueError("A refund date requires confirmed status")
        return self


class CreateRefundRequest(RefundStatusFields):
    amount_minor: MinorAmount = Field(gt=0)
    refund_reference: RefundReference | None = None
    requested_on: date | None = None

    @model_validator(mode="after")
    def validate_dates(self) -> Self:
        if self.requested_on and self.refunded_on and self.refunded_on < self.requested_on:
            raise ValueError("The refund date cannot be before the request date")
        return self


class ResolveRefundRequest(RefundStatusFields):
    status: Literal["confirmed", "cancelled"] = Field()


class RefundResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    purchase_id: UUID
    amount_minor: int
    status: RefundStatus
    refund_reference: str | None
    requested_on: date | None
    refunded_on: date | None
    created_at: datetime
