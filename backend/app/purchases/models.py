from datetime import date, datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    String,
    UniqueConstraint,
    Uuid,
    false,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models import Base


class Purchase(Base):
    __tablename__ = "purchases"
    __table_args__ = (
        CheckConstraint("total_minor >= 0", name="ck_purchases_total_nonnegative"),
        CheckConstraint("currency ~ '^[A-Z]{3}$'", name="ck_purchases_currency_format"),
        Index("ix_purchases_user_purchased_on", "user_id", "purchased_on"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    from_gmail: Mapped[bool] = mapped_column(Boolean, server_default=false())
    store_name: Mapped[str] = mapped_column(String(120))
    order_number: Mapped[str | None] = mapped_column(String(120))
    purchased_on: Mapped[date]
    currency: Mapped[str] = mapped_column(String(3))
    total_minor: Mapped[int] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
    )

    items: Mapped[list["PurchaseItem"]] = relationship(
        order_by="PurchaseItem.position",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class PurchaseItem(Base):
    __tablename__ = "purchase_items"
    __table_args__ = (
        UniqueConstraint("purchase_id", "position", name="uq_purchase_items_position"),
        CheckConstraint("position > 0", name="ck_purchase_items_position_positive"),
        CheckConstraint("quantity > 0", name="ck_purchase_items_quantity_positive"),
        CheckConstraint(
            "unit_price_minor >= 0", name="ck_purchase_items_price_nonnegative"
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    purchase_id: Mapped[UUID] = mapped_column(
        ForeignKey("purchases.id", ondelete="CASCADE")
    )
    position: Mapped[int]
    name: Mapped[str] = mapped_column(String(200))
    variant: Mapped[str | None] = mapped_column(String(160))
    quantity: Mapped[int]
    unit_price_minor: Mapped[int | None] = mapped_column(BigInteger)
