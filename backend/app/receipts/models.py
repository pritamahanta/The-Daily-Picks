from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    false,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models import Base


class ReceiptImport(Base):
    __tablename__ = "receipt_imports"
    __table_args__ = (
        UniqueConstraint(
            "user_id", "provider_message_id", name="uq_receipt_imports_user_message"
        ),
        CheckConstraint(
            "status IN ('received', 'needs_review', 'imported', 'archived')",
            name="ck_receipt_imports_status",
        ),
        Index("ix_receipt_imports_purchase_id", "purchase_id"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    purchase_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("purchases.id", name="fk_receipt_imports_purchase", ondelete="SET NULL")
    )
    from_gmail: Mapped[bool] = mapped_column(Boolean, server_default=false())
    provider_message_id: Mapped[str] = mapped_column(String(255))
    sender_email: Mapped[str] = mapped_column(String(254))
    subject: Mapped[str] = mapped_column(String(512), server_default="")
    body_text: Mapped[str] = mapped_column(Text)
    draft_data: Mapped[dict[str, str | int | None] | None] = mapped_column(JSONB(none_as_null=True))
    status: Mapped[str] = mapped_column(String(16), server_default="received")
    received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
    )


class ReceiptForwardingAddress(Base):
    __tablename__ = "receipt_forwarding_addresses"

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    address_key: Mapped[str] = mapped_column(String(32), unique=True)
