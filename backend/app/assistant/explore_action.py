import asyncio
from dataclasses import dataclass
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationError

from app.assistant.store_actions import StoreNameArgs
from app.assistant.store_removal import matching_stores
from app.explore.routes import Product, discover_saved_stores
from app.explore.saved_store_web import StoreListing
from app.stores.catalogs import catalog_for_url
from app.stores.routes import saved_stores_for_user

EXPLORE_UPDATE_LIMIT = 16


StoreLabel = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


class ExploreViewArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: Literal["keep", "only", "add", "all"]
    include_stores: Annotated[list[StoreLabel], Field(max_length=12)]
    exclude_stores: Annotated[list[StoreLabel], Field(max_length=12)]
    sort: Literal["keep", "relevance", "lowest-price"]


class ExploreUpdate(BaseModel):
    store_name: str | None = None
    products: list[Product] = Field(default_factory=list)
    webListings: list[StoreListing] = Field(default_factory=list)
    view: ExploreViewArgs | None = None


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


UPDATE_EXPLORE_VIEW_TOOL = {
    "type": "function",
    "name": "update_explore_view",
    "description": (
        "Change the current Explore view. Combine store and sort changes in one call. "
        "Use only with include_stores for 'just show' or 'only show'; add to include alongside the current choices; "
        "keep with exclude_stores to hide named stores; all to reset store filters. "
        "Use keep for unchanged sort. These changes affect the view only."
    ),
    "parameters": ExploreViewArgs.model_json_schema(),
    "strict": True,
}


def find_saved_store(name, saved):
    matches = matching_stores(name, saved)
    if not matches:
        matches = [
            row for row in saved
            if (catalog := catalog_for_url(row.website_url)) and catalog.mention.fullmatch(name)
        ]
    if not matches:
        return None, f"I couldn’t find {name} in My Stores. Which saved store do you mean?"
    if len(matches) != 1:
        return None, f"More than one saved store matches {name}. Give me the website address of the one you mean."
    return matches[0], None


def update_explore_view(user_id: UUID, arguments: str) -> StoreExploreResult:
    try:
        view = ExploreViewArgs.model_validate_json(arguments)
    except ValidationError:
        return StoreExploreResult("How would you like me to change your Explore view?")

    if (view.mode in {"add", "only"}) != bool(view.include_stores):
        return StoreExploreResult("Which stores should I show in Explore?")
    if view.mode == "keep" and not view.exclude_stores and view.sort == "keep":
        return StoreExploreResult("How would you like me to change your Explore view?")

    names = [*view.include_stores, *view.exclude_stores]
    resolved = {}
    if names:
        saved = saved_stores_for_user(user_id)
        for name in dict.fromkeys(names):
            store, error = find_saved_store(name, saved)
            if error:
                return StoreExploreResult(error)
            resolved[name] = store.catalog_name or store.name

    included = list(dict.fromkeys(resolved[name] for name in view.include_stores))
    excluded = list(dict.fromkeys(resolved[name] for name in view.exclude_stores))
    if set(included).intersection(excluded):
        return StoreExploreResult("You named the same store to show and hide. Should I show it or hide it?")

    messages = []
    if view.mode == "only":
        messages.append(f"Explore now shows only {', '.join(included)}.")
    elif view.mode == "add":
        messages.append(f"Explore now includes {', '.join(included)}.")
    elif view.mode == "all":
        messages.append("I cleared Explore’s store filters.")
    if excluded and view.mode != "only":
        messages.append(f"I hid {', '.join(excluded)} in Explore.")
    if view.sort != "keep":
        label = "lowest listed price" if view.sort == "lowest-price" else "relevance"
        messages.append(f"Explore is sorted by {label}.")

    return StoreExploreResult(
        " ".join(messages),
        ExploreUpdate(view=view.model_copy(update={"include_stores": included, "exclude_stores": excluded})),
    )


def open_store_in_explore(user_id: UUID, arguments: str) -> StoreExploreResult:
    try:
        name = StoreNameArgs.model_validate_json(arguments).store_name
    except ValidationError:
        return StoreExploreResult("Which saved store should I check in Explore?")

    store, error = find_saved_store(name, saved_stores_for_user(user_id))
    if error:
        return StoreExploreResult(error)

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
