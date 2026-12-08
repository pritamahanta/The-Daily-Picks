from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Integer, String, UniqueConstraint, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models import Base


class ProductCollection(Base):
    __tablename__ = "product_collections"
    __table_args__ = (
        UniqueConstraint("user_id", "name_key", name="uq_product_collections_user_name"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(String(80))
    name_key: Mapped[str] = mapped_column(String(256))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class CollectionProduct(Base):
    __tablename__ = "collection_products"
    __table_args__ = (
        UniqueConstraint("collection_id", "product_url", name="uq_collection_products_collection_url"),
        CheckConstraint("price_paise > 0", name="ck_collection_products_positive_price"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    collection_id: Mapped[UUID] = mapped_column(ForeignKey("product_collections.id", ondelete="CASCADE"))
    product_url: Mapped[str] = mapped_column(String(512))
    name: Mapped[str] = mapped_column(String(180))
    retailer: Mapped[str] = mapped_column(String(120))
    image_url: Mapped[str] = mapped_column(String(2048))
    price_paise: Mapped[int] = mapped_column(Integer)
    price_from: Mapped[bool] = mapped_column(Boolean)
    pre_order: Mapped[bool] = mapped_column(Boolean)
    fit_note: Mapped[str] = mapped_column(String(240))
    saved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
