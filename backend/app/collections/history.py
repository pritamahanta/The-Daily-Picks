from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.collections.models import CollectionProduct, ProductCollection
from app.database import get_engine

SAVED_PRODUCT_LIMIT = 40
NEWEST_SAVES_FIRST = (CollectionProduct.saved_at.desc(), CollectionProduct.id.desc())


def owned_products(user_id: UUID):
    return (
        select(CollectionProduct)
        .join(ProductCollection, ProductCollection.id == CollectionProduct.collection_id)
        .where(ProductCollection.user_id == user_id)
    )


def unique_saved_products(user_id: UUID):
    ranked = (
        owned_products(user_id)
        .with_only_columns(
            CollectionProduct.id,
            func.row_number().over(
                partition_by=CollectionProduct.product_url,
                order_by=NEWEST_SAVES_FIRST,
            ).label("position"),
        )
        .subquery()
    )
    return (
        select(CollectionProduct)
        .join(ranked, ranked.c.id == CollectionProduct.id)
        .where(ranked.c.position == 1)
        .order_by(*NEWEST_SAVES_FIRST)
    )


def recent_saved_products(user_id: UUID) -> list[tuple[str, str]]:
    statement = (
        unique_saved_products(user_id)
        .with_only_columns(CollectionProduct.product_url, CollectionProduct.name)
        .limit(SAVED_PRODUCT_LIMIT)
    )
    with Session(get_engine()) as session:
        return [(url, name) for url, name in session.execute(statement)]


def popular_product_urls(candidates: list[str]) -> set[str]:
    if not candidates:
        return set()
    since = datetime.now(UTC) - timedelta(days=30)
    statement = (
        select(CollectionProduct.product_url)
        .join(ProductCollection, ProductCollection.id == CollectionProduct.collection_id)
        .where(CollectionProduct.product_url.in_(candidates), CollectionProduct.saved_at >= since)
        .group_by(CollectionProduct.product_url)
        .having(func.count(ProductCollection.user_id.distinct()) >= 3)
    )
    with Session(get_engine()) as session:
        return set(session.scalars(statement))
