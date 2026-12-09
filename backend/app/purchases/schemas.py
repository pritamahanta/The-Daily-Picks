from datetime import date, datetime
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints


StoreText = Annotated[str, StringConstraints(
    strip_whitespace=True, min_length=1, max_length=120, pattern=r"^[^\x00]+$"
)]
ItemName = Annotated[str, StringConstraints(
    strip_whitespace=True, min_length=1, max_length=200, pattern=r"^[^\x00]+$"
)]
ItemVariant = Annotated[str, StringConstraints(
    strip_whitespace=True, min_length=1, max_length=160, pattern=r"^[^\x00]+$"
)]
CurrencyCode = Annotated[str, StringConstraints(pattern=r"^[A-Z]{3}$")]
# Keep amounts exact when decoded as JSON numbers by the JavaScript frontend.
MinorAmount = Annotated[int, Field(strict=True, ge=0, le=9_007_199_254_740_991)]
Quantity = Annotated[int, Field(strict=True, ge=1, le=2_147_483_647)]


class CreatePurchaseItemRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: ItemName
    variant: ItemVariant | None = None
    quantity: Quantity
    unit_price_minor: MinorAmount | None = None


class CreatePurchaseRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    store_name: StoreText
    order_number: StoreText | None = None
    purchased_on: date
    currency: CurrencyCode
    total_minor: MinorAmount
    items: list[CreatePurchaseItemRequest] = Field(default_factory=list, max_length=100)


class PurchaseItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    position: int
    name: str
    variant: str | None
    quantity: int
    unit_price_minor: int | None


class PurchaseResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    store_name: str
    order_number: str | None
    purchased_on: date
    currency: str
    total_minor: int
    created_at: datetime
    items: list[PurchaseItemResponse]


class ActivePurchaseResponse(PurchaseResponse):
    pending_shipments: int
    shipped_shipments: int
    delivered_shipments: int
    earliest_expected_delivery_on: date | None
    expected_completion_on: date | None
    pending_refunds: int


class CurrencySpending(BaseModel):
    currency: str
    # A monthly sum can exceed the JavaScript safe integer range.
    total_paid_minor: str
    total_refunded_minor: str
    net_spent_minor: str
    purchase_count: int


class MonthlySpendingResponse(BaseModel):
    month: str
    totals: list[CurrencySpending]
