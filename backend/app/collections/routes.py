from datetime import datetime
import re
from typing import Annotated
from urllib.parse import urlsplit
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, ConfigDict, Field, HttpUrl, StringConstraints
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.collections.history import NEWEST_SAVES_FIRST, owned_products, unique_saved_products
from app.collections.models import CollectionProduct, ProductCollection
from app.current_user import CurrentUser, get_current_user
from app.database import get_engine
from app.stores.catalogs import catalog_for_url
from app.stores.models import SavedStore

router = APIRouter(prefix="/api/collections", tags=["collections"])
SignedIn = Annotated[CurrentUser, Depends(get_current_user)]
CollectionName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80, pattern=r"^[^\x00-\x1f\x7f]+$")]


class CollectionInput(BaseModel):
    name: CollectionName


class CollectionSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str


class ProductSnapshot(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=180, pattern=r"^[^\x00]+$")]
    product_url: HttpUrl
    image_url: HttpUrl
    price_paise: int = Field(gt=0, le=999_999_999, strict=True)
    price_from: bool = False
    pre_order: bool = False
    fit_note: Annotated[str, StringConstraints(max_length=240, pattern=r"^[^\x00]*$")] = ""


class SaveProductInput(BaseModel):
    collection_name: CollectionName
    product: ProductSnapshot


class SavedProduct(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    retailer: str
    product_url: str
    image_url: str
    price_paise: int
    price_from: bool
    pre_order: bool
    fit_note: str
    saved_at: datetime


class SaveResult(BaseModel):
    collection: CollectionSummary
    product: SavedProduct


class SaveStatus(BaseModel):
    saved: bool


def get_or_create_collection(session: Session, user_id: UUID, name: str) -> ProductCollection:
    name_key = name.casefold()
    statement = (
        insert(ProductCollection).values(user_id=user_id, name=name, name_key=name_key)
        .on_conflict_do_nothing(index_elements=[ProductCollection.user_id, ProductCollection.name_key])
        .returning(ProductCollection)
    )
    collection = session.scalars(statement).one_or_none()
    if collection is not None:
        return collection
    return session.scalars(select(ProductCollection).where(
        ProductCollection.user_id == user_id, ProductCollection.name_key == name_key,
    )).one()


def owned_collection(session: Session, user_id: UUID, collection_id: UUID) -> None:
    found = session.scalar(select(ProductCollection.id).where(
        ProductCollection.id == collection_id, ProductCollection.user_id == user_id,
    ))
    if found is None:
        raise HTTPException(status_code=404, detail="Collection not found")


@router.get("")
def list_collections(current_user: SignedIn, response: Response) -> list[CollectionSummary]:
    statement = select(ProductCollection).where(ProductCollection.user_id == current_user.id).order_by(
        ProductCollection.created_at.desc(), ProductCollection.id.desc(),
    )
    response.headers["Cache-Control"] = "no-store"
    with Session(get_engine()) as session:
        return [CollectionSummary.model_validate(row) for row in session.scalars(statement)]


@router.post("")
def create_collection(payload: CollectionInput, current_user: SignedIn) -> CollectionSummary:
    with Session(get_engine()) as session, session.begin():
        return CollectionSummary.model_validate(get_or_create_collection(session, current_user.id, payload.name))


def save_snapshot(snapshot: ProductSnapshot, user_id: UUID, collection_name: str | None) -> SaveResult:
    store = catalog_for_url(str(snapshot.product_url))
    product_path = snapshot.product_url.path or ""
    if (
        store is None or snapshot.product_url.scheme != "https"
        or len(product_path) > 400 or not re.fullmatch(r"/products/[a-z0-9][a-z0-9_-]*/?", product_path)
    ):
        raise HTTPException(status_code=422, detail="Choose a product from Explore")

    image = snapshot.image_url
    image_url = str(image)
    store_cdn = image.host == urlsplit(store.origin).hostname and (image.path or "").startswith("/cdn/shop/")
    if (
        len(image_url) > 2048 or image.scheme != "https" or image.username is not None
        or image.password is not None or image.port != 443 or (image.host != "cdn.shopify.com" and not store_cdn)
    ):
        raise HTTPException(status_code=422, detail="Product image URL is invalid")

    product_url = store.origin + product_path.rstrip("/")
    with Session(get_engine()) as session, session.begin():
        if collection_name is None:
            existing = session.scalar(
                owned_products(user_id).where(CollectionProduct.product_url == product_url)
                .order_by(*NEWEST_SAVES_FIRST).limit(1)
            )
            if existing is not None:
                return SaveResult(
                    collection=CollectionSummary.model_validate(session.get(ProductCollection, existing.collection_id)),
                    product=SavedProduct.model_validate(existing),
                )

        store_urls = session.scalars(select(SavedStore.website_url).where(SavedStore.user_id == user_id))
        if not any(catalog_for_url(url) == store for url in store_urls):
            raise HTTPException(status_code=409, detail="Save the retailer in My Stores first")

        collection = get_or_create_collection(session, user_id, collection_name or "Saved")
        statement = (
            insert(CollectionProduct)
            .values(
                collection_id=collection.id, name=snapshot.name, retailer=store.name, product_url=product_url,
                image_url=image_url, price_paise=snapshot.price_paise, price_from=snapshot.price_from,
                pre_order=snapshot.pre_order, fit_note=snapshot.fit_note,
            )
            .on_conflict_do_nothing(index_elements=[CollectionProduct.collection_id, CollectionProduct.product_url])
            .returning(CollectionProduct)
        )
        product = session.scalars(statement).one_or_none()
        if product is None:
            product = session.scalars(select(CollectionProduct).where(
                CollectionProduct.collection_id == collection.id, CollectionProduct.product_url == product_url,
            )).one()
        return SaveResult(
            collection=CollectionSummary.model_validate(collection), product=SavedProduct.model_validate(product),
        )


@router.post("/save")
def save_product(payload: SaveProductInput, current_user: SignedIn) -> SaveResult:
    return save_snapshot(payload.product, current_user.id, payload.collection_name)


@router.get("/saved")
def list_saved_products(current_user: SignedIn, response: Response) -> list[SavedProduct]:
    response.headers["Cache-Control"] = "no-store"
    with Session(get_engine()) as session:
        return [
            SavedProduct.model_validate(product)
            for product in session.scalars(unique_saved_products(current_user.id))
        ]


@router.get("/saved/status")
def saved_product_status(
    current_user: SignedIn, response: Response, url: Annotated[str, Query(min_length=1, max_length=512)],
) -> SaveStatus:
    response.headers["Cache-Control"] = "no-store"
    statement = owned_products(current_user.id).where(CollectionProduct.product_url == url)
    id_query = statement.with_only_columns(CollectionProduct.id).limit(1)
    with Session(get_engine()) as session:
        return SaveStatus(saved=session.scalar(id_query) is not None)


@router.post("/saved")
def save_to_list(snapshot: ProductSnapshot, current_user: SignedIn) -> SavedProduct:
    return save_snapshot(snapshot, current_user.id, collection_name=None).product


@router.delete("/saved/{product_id}", status_code=204)
def remove_saved_product(product_id: UUID, current_user: SignedIn) -> Response:
    product_url = (
        owned_products(current_user.id)
        .where(CollectionProduct.id == product_id)
        .with_only_columns(CollectionProduct.product_url)
        .correlate(None)
        .scalar_subquery()
    )
    owned_collections = select(ProductCollection.id).where(ProductCollection.user_id == current_user.id)
    statement = delete(CollectionProduct).where(
        CollectionProduct.product_url == product_url,
        CollectionProduct.collection_id.in_(owned_collections),
    )
    # Remove every copy of a product from the unified shortlist.
    with Session(get_engine()) as session, session.begin():
        session.execute(statement)
    return Response(status_code=204)


@router.get("/{collection_id}/products")
def list_products(collection_id: UUID, current_user: SignedIn, response: Response) -> list[SavedProduct]:
    response.headers["Cache-Control"] = "no-store"
    with Session(get_engine()) as session:
        owned_collection(session, current_user.id, collection_id)
        statement = select(CollectionProduct).where(CollectionProduct.collection_id == collection_id).order_by(
            CollectionProduct.saved_at.desc(), CollectionProduct.id.desc(),
        )
        return [SavedProduct.model_validate(row) for row in session.scalars(statement)]


@router.delete("/{collection_id}/products/{product_id}", status_code=204)
def remove_product(collection_id: UUID, product_id: UUID, current_user: SignedIn) -> Response:
    with Session(get_engine()) as session, session.begin():
        owned_collection(session, current_user.id, collection_id)
        session.execute(delete(CollectionProduct).where(
            CollectionProduct.collection_id == collection_id, CollectionProduct.id == product_id,
        ))
    return Response(status_code=204)
