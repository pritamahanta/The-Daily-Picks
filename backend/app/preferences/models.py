from uuid import UUID

from sqlalchemy import JSON, CheckConstraint, ForeignKey, Integer
from sqlalchemy.orm import Mapped, mapped_column

from app.models import Base


class ShoppingPreferences(Base):
    __tablename__ = "shopping_preferences"
    __table_args__ = (
        CheckConstraint("budget_paise > 0", name="ck_shopping_preferences_positive_budget"),
    )

    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    budget_paise: Mapped[int | None] = mapped_column(Integer)
    fits: Mapped[list[str]] = mapped_column(JSON)
    colors: Mapped[list[str]] = mapped_column(JSON)
    styles: Mapped[list[str]] = mapped_column(JSON)
