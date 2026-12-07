from datetime import date, datetime
from uuid import UUID, uuid4

from sqlalchemy import BigInteger, CheckConstraint, DateTime, ForeignKey, Index, String, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models import Base


class Refund(Base):
    __tablename__ = "refunds"
    __table_args__ = (
        CheckConstraint("amount_minor > 0", name="ck_refunds_amount_positive"),
        CheckConstraint(
            "status IN ('pending', 'confirmed', 'cancelled')",
            name="ck_refunds_status",
        ),
        CheckConstraint(
            "(status = 'confirmed') = (refunded_on IS NOT NULL)",
            name="ck_refunds_confirmation_date",
        ),
        CheckConstraint(
            "refunded_on >= requested_on",
            name="ck_refunds_date_order",
        ),
        Index("ix_refunds_purchase_id", "purchase_id"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    purchase_id: Mapped[UUID] = mapped_column(
        ForeignKey("purchases.id", ondelete="CASCADE")
    )
    # Store the amount in the parent purchase's currency and minor units.
    amount_minor: Mapped[int] = mapped_column(BigInteger)
    status: Mapped[str] = mapped_column(String(16), server_default="pending")
    refund_reference: Mapped[str | None] = mapped_column(String(120))
    requested_on: Mapped[date | None]
    refunded_on: Mapped[date | None]
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
    )
