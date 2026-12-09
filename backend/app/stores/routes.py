from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from psycopg.errors import UniqueViolation
from pydantic import BaseModel, ConfigDict, Field, HttpUrl, StringConstraints, field_validator
from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.current_user import CurrentUser, get_current_user
from app.database import get_engine
from app.stores.catalogs import STOREFRONTS, catalog_for_url
from app.stores.models import SavedStore


router = APIRouter(prefix="/api/stores", tags=["stores"])


class SaveStoreRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)
    ]
    website_url: HttpUrl

    @field_validator("name")
    @classmethod
    def validate_name(cls, name: str) -> str:
        if "\x00" in name:
            raise ValueError("Store name cannot contain a null character")
        return name

    @field_validator("website_url")
    @classmethod
    def validate_website_url(cls, url: HttpUrl) -> HttpUrl:
        if not url.host or url.username is not None or url.password is not None:
            raise ValueError("Enter a store URL with a host and without credentials")
        if len(str(url)) > 512:
            raise ValueError("Store URL must be at most 512 characters")
        return url


class SavedStoreResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    website_url: str
    created_at: datetime
    catalog_name: str | None = None


def store_response(store: SavedStore) -> SavedStoreResponse:
    catalog = catalog_for_url(store.website_url)
    return SavedStoreResponse(
        id=store.id, name=store.name, website_url=store.website_url, created_at=store.created_at,
        catalog_name=catalog.name if catalog else None,
    )


class SearchableCatalog(BaseModel):
    name: str
    website_url: str


@router.get("/catalogs")
def list_catalogs(
    _current_user: Annotated[CurrentUser, Depends(get_current_user)],
) -> list[SearchableCatalog]:
    return [SearchableCatalog(name=store.name, website_url=store.origin) for store in STOREFRONTS]


@router.get("")
def list_stores(
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    response: Response,
) -> list[SavedStoreResponse]:
    response.headers["Cache-Control"] = "no-store"
    return saved_stores_for_user(current_user.id)


def saved_stores_for_user(user_id: UUID) -> list[SavedStoreResponse]:
    statement = (
        select(SavedStore)
        .where(SavedStore.user_id == user_id)
        .order_by(SavedStore.created_at.desc(), SavedStore.id.desc())
    )
    with Session(get_engine()) as session:
        return [store_response(store) for store in session.scalars(statement)]


@router.post("", status_code=status.HTTP_201_CREATED)
def save_store(
    payload: SaveStoreRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
) -> SavedStoreResponse:
    return save_store_for_user(current_user.id, payload)


def save_store_for_user(user_id: UUID, payload: SaveStoreRequest) -> SavedStoreResponse:
    statement = (
        insert(SavedStore)
        .values(
            user_id=user_id,
            name=payload.name,
            website_url=str(payload.website_url),
        )
        .on_conflict_do_nothing(index_elements=[SavedStore.user_id, SavedStore.website_url])
        .returning(SavedStore)
    )
    with Session(get_engine()) as session, session.begin():
        store = session.scalars(statement).one_or_none()
        if store is None:
            raise HTTPException(status_code=409, detail="This store URL is already saved")
        return store_response(store)


@router.put("/{store_id}")
def update_store(
    store_id: UUID,
    payload: SaveStoreRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
) -> SavedStoreResponse:
    statement = (
        update(SavedStore)
        .where(SavedStore.id == store_id, SavedStore.user_id == current_user.id)
        .values(name=payload.name, website_url=str(payload.website_url))
        .returning(SavedStore)
    )
    try:
        with Session(get_engine()) as session, session.begin():
            store = session.scalars(statement).one_or_none()
            if store is None:
                raise HTTPException(status_code=404, detail="Saved store not found")
            return store_response(store)
    except IntegrityError as exc:
        if (
            isinstance(exc.orig, UniqueViolation)
            and exc.orig.diag.constraint_name == "uq_saved_stores_user_website_url"
        ):
            raise HTTPException(status_code=409, detail="This store URL is already saved") from exc
        raise


class RemoveStoresRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    store_ids: Annotated[list[UUID], Field(min_length=1, max_length=20)]


def remove_stores_for_user(user_id: UUID, store_ids: list[UUID]) -> list[UUID]:
    statement = (
        delete(SavedStore)
        .where(SavedStore.user_id == user_id, SavedStore.id.in_(store_ids))
        .returning(SavedStore.id)
    )
    with Session(get_engine()) as session, session.begin():
        return list(session.scalars(statement))


@router.post("/remove")
def remove_stores(
    payload: RemoveStoresRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
) -> list[UUID]:
    return remove_stores_for_user(current_user.id, payload.store_ids)


@router.delete("/{store_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_store(
    store_id: UUID,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
) -> Response:
    if not remove_stores_for_user(current_user.id, [store_id]):
        raise HTTPException(status_code=404, detail="Saved store not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
