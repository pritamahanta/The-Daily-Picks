from datetime import datetime
from uuid import UUID

from sqlalchemy import DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models import Base


class GmailConnection(Base):
    __tablename__ = "gmail_connections"

    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    email: Mapped[str | None] = mapped_column(String(254))
    encrypted_refresh_token: Mapped[str | None] = mapped_column(Text)
    state_hash: Mapped[str | None] = mapped_column(String(64), unique=True)
    code_verifier: Mapped[str | None] = mapped_column(String(86))
    state_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class GmailSendAttempt(Base):
    __tablename__ = "gmail_send_attempts"

    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    request_id: Mapped[UUID] = mapped_column(primary_key=True)
    fingerprint: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(16))
    gmail_message_id: Mapped[str | None] = mapped_column(String(128))
