from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.collections.models import CollectionProduct, ProductCollection
from app.database import get_engine

SAVED_PRODUCT_LIMIT = 40


def recent_saved_products(user_id: UUID) -> list[tuple[str, str]]:
    ranked = (
        select(
            CollectionProduct.product_url.label("url"),
            CollectionProduct.name,
            CollectionProduct.saved_at,
            CollectionProduct.id,
            func.row_number().over(
                partition_by=CollectionProduct.product_url,
                order_by=(CollectionProduct.saved_at.desc(), CollectionProduct.id.desc()),
            ).label("position"),
        )
        .join(ProductCollection, ProductCollection.id == CollectionProduct.collection_id)
        .where(ProductCollection.user_id == user_id)
        .subquery()
    )
    statement = (
        select(ranked.c.url, ranked.c.name)
        .where(ranked.c.position == 1)
        .order_by(ranked.c.saved_at.desc(), ranked.c.id.desc())
        .limit(SAVED_PRODUCT_LIMIT)
    )
    with Session(get_engine()) as session:
        return [(url, name) for url, name in session.execute(statement)]
