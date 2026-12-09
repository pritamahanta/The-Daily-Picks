import asyncio
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal
from uuid import UUID

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.collections.history import unique_saved_products
from app.collections.models import CollectionProduct
from app.database import get_engine
from app.explore.routes import search_saved_stores
from app.gmail.routes import gmail_status_for_user
from app.preferences.profile import load_preferences
from app.purchases.models import Purchase
from app.purchases.routes import (
    active_purchases_for_user,
    is_active,
    is_completed,
    monthly_spending_for_user,
    purchases_for_user,
)
from app.refunds.models import Refund
from app.stores.models import SavedStore
from app.stores.routes import saved_stores_for_user


PAGE_SIZE = 10
IST = timezone(timedelta(hours=5, minutes=30))


class ReadArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")


class OrderPageArgs(ReadArgs):
    view: Literal["ongoing", "history"]
    offset: Annotated[int, Field(ge=0, le=2_147_483_647)]


class SpendingArgs(ReadArgs):
    month: Annotated[str, StringConstraints(pattern=r"^(current|[0-9]{4}-(0[1-9]|1[0-2]))$")]


class RefundArgs(ReadArgs):
    purchase_id: UUID


class ProductSearchArgs(ReadArgs):
    query: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


def count_saved_stores(user_id: UUID) -> int:
    statement = select(func.count()).select_from(SavedStore).where(SavedStore.user_id == user_id)
    with Session(get_engine()) as session:
        return session.execute(statement).scalar_one()


def read_stores(user_id: UUID, _args: BaseModel) -> dict:
    stores = saved_stores_for_user(user_id)
    return {
        "count": len(stores),
        "stores": [
            {"name": store.name, "catalog_source": "direct" if store.catalog_name else "indexed_search"}
            for store in stores[:40]
        ],
        "names_truncated": len(stores) > 40,
    }


class StoreInventoryArgs(ReadArgs):
    scope: Literal["saved", "explore"]


STORE_INVENTORY_TOOL = {
    "type": "function",
    "name": "show_store_inventory",
    "description": (
        "Answer using the current count and names of saved stores. Use scope 'explore' if asked "
        "which saved stores Explore can check. For questions combining other account facts, call read_my_stores instead."
    ),
    "parameters": StoreInventoryArgs.model_json_schema(),
    "strict": True,
}


def store_inventory_reply(snapshot: dict, scope: Literal["saved", "explore"]) -> str:
    count = snapshot["count"]
    if not count:
        return "You have no saved stores in My Stores."
    names = ", ".join(store["name"] for store in snapshot["stores"])
    noun = "store" if count == 1 else "stores"
    if snapshot["names_truncated"]:
        answer = f"You have {count} saved {noun}. The {len(snapshot['stores'])} most recent are {names}."
    else:
        answer = f"You have {count} saved {noun} in My Stores: {names}."
    if scope == "explore":
        answer += " Explore checks these stores for product listings. Listings may be unavailable from some stores."
    return answer


def read_orders(user_id: UUID, args: OrderPageArgs) -> dict:
    if args.view == "ongoing":
        orders = active_purchases_for_user(user_id, PAGE_SIZE + 1, args.offset)
        condition = is_active()
    else:
        orders = purchases_for_user(user_id, PAGE_SIZE + 1, args.offset, completed_only=True)
        condition = is_completed()
    count = select(func.count()).select_from(Purchase).where(Purchase.user_id == user_id, condition)
    with Session(get_engine()) as session:
        total = session.scalar(count)
    summaries = []
    for order in orders[:PAGE_SIZE]:
        summary = order.model_dump(mode="json", exclude={"items", "created_at"})
        summary["items"] = [
            {"name": item.name, "quantity": item.quantity}
            for item in order.items[:8]
        ]
        summary["items_truncated"] = len(order.items) > 8
        summaries.append(summary)
    return {
        "view": args.view,
        "count": total,
        "orders": summaries,
        "next_offset": args.offset + PAGE_SIZE if len(orders) > PAGE_SIZE else None,
    }


def read_spending(user_id: UUID, args: SpendingArgs) -> dict:
    month = datetime.now(IST).strftime("%Y-%m") if args.month == "current" else args.month
    return monthly_spending_for_user(user_id, month, completed_only=True).model_dump(mode="json")


def read_refunds(user_id: UUID, args: RefundArgs) -> dict:
    with Session(get_engine()) as session:
        currency = session.scalar(select(Purchase.currency).where(
            Purchase.id == args.purchase_id, Purchase.user_id == user_id,
        ))
        if currency is None:
            raise HTTPException(status_code=404, detail="Purchase not found")
        return refund_summary(session, args.purchase_id, currency)


def refund_summary(session: Session, purchase_id: UUID, currency: str) -> dict:
    statement = (
        select(Refund)
        .where(Refund.purchase_id == purchase_id)
        .order_by(Refund.created_at.desc(), Refund.id.desc())
        .limit(PAGE_SIZE + 1)
    )
    refunds = list(session.scalars(statement))
    return {
        "currency": currency,
        "refunds": [
            {
                "status": refund.status,
                "amount_minor": refund.amount_minor,
                "requested_on": refund.requested_on.isoformat() if refund.requested_on else None,
                "refunded_on": refund.refunded_on.isoformat() if refund.refunded_on else None,
            }
            for refund in refunds[:PAGE_SIZE]
        ],
        "has_more": len(refunds) > PAGE_SIZE,
    }


def read_saved_items(user_id: UUID, _args: BaseModel) -> dict:
    items = unique_saved_products(user_id)
    count = select(func.count()).select_from(items.order_by(None).subquery())
    preview = items.with_only_columns(
        CollectionProduct.name, CollectionProduct.retailer, CollectionProduct.price_paise,
    ).limit(PAGE_SIZE)
    with Session(get_engine()) as session:
        return {
            "count": session.scalar(count),
            "items": [dict(row) for row in session.execute(preview).mappings()],
        }


def read_preferences(user_id: UUID, _args: BaseModel) -> dict:
    return load_preferences(user_id).model_dump(mode="json")


def read_connections(user_id: UUID, _args: BaseModel) -> dict:
    gmail = gmail_status_for_user(user_id)
    status = gmail.model_dump(mode="json", exclude={"email"})
    return {"gmail": {"connected": gmail.email is not None, **status}}


def read_explore(user_id: UUID, args: ProductSearchArgs) -> dict:
    try:
        result = asyncio.run(search_saved_stores(args.query, user_id, use_ai=False))
    except HTTPException as error:
        if error.status_code != 503:
            raise
        return {"error": "Live store search is temporarily unavailable."}
    return {
        "scope": result.scope,
        "searched_stores": result.searchedStores,
        "unavailable_stores": result.unavailableStores,
        "products": [
            {"name": item.name, "brand": item.brand, "price_inr": item.price, "price_from": item.priceFrom,
             "pre_order": item.preOrder, "url": item.url}
            for item in result.products[:PAGE_SIZE]
        ],
        "store_listings": [
            {"name": item.name, "brand": item.brand, "url": item.url}
            for item in result.webListings[:PAGE_SIZE]
        ],
        "unpriced_stores_omitted": result.unpricedStoresOmitted,
    }


READ_ACTIONS = {
    "read_my_stores": (ReadArgs, read_stores, "Get saved store names and whether Explore uses a direct catalog or an indexed web lookup."),
    "list_orders": (OrderPageArgs, read_orders, "Read ongoing Orders or completed History, including total count. Start at offset 0."),
    "read_monthly_spending": (SpendingArgs, read_spending, "Read History spending by currency after confirmed refunds. Use current or YYYY-MM."),
    "read_order_refunds": (RefundArgs, read_refunds, "Check refunds for a purchase ID from search_purchases or list_orders."),
    "read_saved_items": (ReadArgs, read_saved_items, "Count saved products and list the 10 most recently saved items with prices."),
    "read_shopping_preferences": (ReadArgs, read_preferences, "Get the signed-in user's saved fits, styles, colors and budget."),
    "read_connections": (ReadArgs, read_connections, "Read Gmail connection, order sync and access status."),
    "search_explore": (ProductSearchArgs, read_explore, "Search live products and indexed product pages from the user's saved stores. Include item, store or budget terms as relevant."),
}

APP_READ_TOOLS = [
    {"type": "function", "name": name, "description": description, "parameters": args.model_json_schema(), "strict": True}
    for name, (args, _handler, description) in READ_ACTIONS.items()
]


def call_read_tool(user_id: UUID, name: str, arguments: str) -> dict:
    args, handler, _description = READ_ACTIONS[name]
    return handler(user_id, args.model_validate_json(arguments))
