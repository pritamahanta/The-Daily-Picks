import asyncio
from dataclasses import dataclass
from uuid import UUID

from pydantic import BaseModel, ValidationError

from app.assistant.store_actions import StoreNameArgs
from app.assistant.store_removal import matching_stores
from app.explore.routes import Product, discover_saved_stores
from app.explore.saved_store_web import StoreListing
from app.stores.catalogs import catalog_for_url
from app.stores.routes import saved_stores_for_user

EXPLORE_UPDATE_LIMIT = 16


class ExploreUpdate(BaseModel):
    store_name: str
    products: list[Product]
    webListings: list[StoreListing]


@dataclass(frozen=True)
class StoreExploreResult:
    answer: str
    update: ExploreUpdate | None = None


OPEN_STORE_IN_EXPLORE_TOOL = {
    "type": "function",
    "name": "open_store_in_explore",
    "description": (
        "Look up a saved store's products and show them in Explore. Use when the user asks to show, "
        "refresh, or add products from a named saved store in Explore, especially when the store is missing from the feed."
    ),
    "parameters": StoreNameArgs.model_json_schema(),
    "strict": True,
}


def open_store_in_explore(user_id: UUID, arguments: str) -> StoreExploreResult:
    try:
        name = StoreNameArgs.model_validate_json(arguments).store_name
    except ValidationError:
        return StoreExploreResult("Which saved store should I check in Explore?")

    saved = saved_stores_for_user(user_id)
    matches = matching_stores(name, saved)
    if not matches:
        matches = [
            row for row in saved
            if (catalog := catalog_for_url(row.website_url)) and catalog.mention.fullmatch(name)
        ]
    if not matches:
        return StoreExploreResult("I couldn’t match that name to a store in My Stores. Which saved store do you mean?")
    if len(matches) != 1:
        return StoreExploreResult("More than one saved store matches. Give me the website address of the one you want to browse.")

    store = matches[0]
    result = asyncio.run(discover_saved_stores(user_id, store_id=store.id))
    products = result.products[:EXPLORE_UPDATE_LIMIT]
    listings = result.webListings[:EXPLORE_UPDATE_LIMIT - len(products)]
    count = len(products) + len(listings)
    if count:
        noun = "product" if count == 1 else "products"
        return StoreExploreResult(
            f"I found {count} {noun} from {store.name} and brought them into Explore.",
            ExploreUpdate(store_name=store.name, products=products, webListings=listings),
        )
    if result.unavailableStores and not result.searchedStores:
        return StoreExploreResult(f"I couldn’t load products from {store.name} right now. Try again in a moment.")
    return StoreExploreResult(f"I checked {store.name} and couldn’t find any product listings to show in Explore right now.")
