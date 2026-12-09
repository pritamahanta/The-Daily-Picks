import asyncio
import json
import logging
import re
from decimal import Decimal
from functools import lru_cache
from itertools import zip_longest
from time import monotonic
from typing import Annotated, Literal
from uuid import UUID
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.assistant.provider import load_assistant_provider
from app.collections.history import owned_products, popular_product_urls
from app.collections.models import CollectionProduct
from app.current_user import CurrentUser, get_current_user
from app.database import get_engine
from app.explore.keyword_matching import has_styles, is_style, padded_words
from app.explore.product_details import PRODUCT_PATH, ProductDetails, fetch_product_details, plain_text, product_image_url
from app.explore.saved_store_web import StoreListing, discovery_query, listing_images, search_store_pages, store_domain
from app.explore.search_agent import FIT_OPTIONS, rank_discovery, run_search_agent
from app.explore.shopping_context import load_shopping_context
from app.stores.catalogs import STOREFRONTS, Storefront, catalog_for_url
from app.stores.models import SavedStore

router = APIRouter(prefix="/api/explore", tags=["explore"])
logger = logging.getLogger(__name__)

RESULT_LIMIT = 10
AGENT_BATCH_LIMIT = 16
DISCOVERY_RANK_LIMIT = 32
MAX_RESPONSE_BYTES = 1_000_000


_RUPEE_AMOUNT = (
    r"(?:₹\s*|INR\s*|Rs\.?\s*)?(?P<amount>\d+(?:,\d{2,3})*(?:\.\d{1,2})?)"
    r"\s*(?P<thousands>k\b)?(?:\s*(?:rupees|INR)\b)?(?!\d|[.,]\d)"
)
_BUDGET = re.compile(
    r"(?:\b(?P<comparison>under|below|less\s+than|up\s*to|within|at\s+most|no\s+more\s+than|"
    r"max(?:imum)?|budget|can\s+spend|can\s+afford)(?:\s+(?:is|of))?|<=|≤)\s*" + _RUPEE_AMOUNT,
    re.IGNORECASE,
)
_BUDGET_SUFFIX = re.compile(
    r"(?<![\w.,])" + _RUPEE_AMOUNT + r"\s*(?:or\s+less|or\s+below|max(?:imum)?|budget)\b",
    re.IGNORECASE,
)
_STOP_WORDS = set("a an and buy find for from i looking me my or please show some the to want with".split())
_FITS = set(FIT_OPTIONS)
_AUDIENCES = {"men", "women", "boys", "girls", "unisex"}
_AUDIENCE_PATTERN = re.compile(r"\b(men|women|boys|girls|unisex)(?:['’]s|s)?\b", re.I)
_TITLE_AUDIENCE = re.compile(r"^(?:hoc\s+)?(men|women|boys|girls|unisex)(?:['’]s|s)?\b", re.I)
_TEE_PATTERN = re.compile(r"\bt[- ]?shirts?\b")
_PLURALS = {
    "hoodies": "hoodie",
    "shirts": "shirt",
    "sweatshirts": "sweatshirt",
    "jackets": "jacket",
    "tees": "tee",
    "polos": "polo",
    "kurtas": "kurta",
    "kurtis": "kurti",
    "grey": "gray",
}


class Product(BaseModel):
    name: str
    brand: str
    category: str
    description: str
    price: float
    priceFrom: bool
    preOrder: bool
    policies: dict[str, str] = Field(default_factory=dict)
    fitNote: str = ""
    matchReason: str | None = None
    popular: bool = False
    image: str
    ratio: float
    url: str
    max_price: Decimal | None = Field(default=None, exclude=True)


class SearchResults(BaseModel):
    products: list[Product]
    webListings: list[StoreListing] = Field(default_factory=list)
    budgetApplied: bool
    unpricedStoresOmitted: bool = False
    searchedStores: list[str]
    unavailableStores: list[str]
    searchMode: Literal["keyword", "ai"] = "keyword"
    scope: Literal["saved", "no_stores", "no_catalogs", "retailer_not_saved"] = "saved"
    rankedWithPreferences: bool = False
    rankedWithSaves: bool = False


class ListingImagesRequest(BaseModel):
    urls: Annotated[list[Annotated[str, StringConstraints(min_length=1, max_length=1000)]], Field(max_length=8)]


class AIQuery(BaseModel):
    q: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


def words(value: str) -> list[str]:
    value = _TEE_PATTERN.sub("tee", value.lower())
    return [_PLURALS.get(word, word) for word in re.findall(r"[a-z0-9]+", value)]


def parse_query(query: str) -> tuple[list[str], list[str], Decimal | None, bool]:
    limits = [
        (
            Decimal(budget["amount"].replace(",", "")) * (1000 if budget["thousands"] else 1),
            " ".join((budget.groupdict().get("comparison") or "").lower().split()) in {"under", "below", "less than"},
        )
        for pattern in (_BUDGET, _BUDGET_SUFFIX)
        for budget in pattern.finditer(query)
    ]
    limit, strict = min(limits, key=lambda item: (item[0], not item[1])) if limits else (None, False)
    search_text = _AUDIENCE_PATTERN.sub(" ", _BUDGET_SUFFIX.sub(" ", _BUDGET.sub(" ", query)))
    terms = list(dict.fromkeys(word for word in words(search_text) if word not in _STOP_WORDS))
    required = [word for word in terms if word not in _FITS]
    fit = [word for word in terms if word in _FITS]
    return required, fit, limit, strict


def category_for(title_words: set[str]) -> str:
    if title_words & {"kurta", "kurti"}:
        return "Kurtas & kurtis"
    if "hoodie" in title_words:
        return "Hoodies"
    if title_words & {"tee", "polo"} or {"t", "shirt"} <= title_words:
        return "Tees & polos"
    if title_words & {"shirt", "overshirt"}:
        return "Shirts"
    if title_words & {"pants", "trousers", "jeans", "shorts", "joggers"}:
        return "Bottoms"
    if title_words & {"jacket", "sweatshirt"}:
        return "Layers"
    return "Other"


def normalize_product(
    storefront: Storefront, item: object, required: list[str], fit: list[str], limit: Decimal | None, strict: bool,
    audience: set[str],
) -> Product | None:
    if not isinstance(item, dict) or item.get("available") is not True:
        return None
    title = item.get("title")
    raw_url = item.get("url")
    raw_image = item.get("image")
    if not all(isinstance(value, str) and value.strip() for value in (title, raw_url, raw_image)):
        return None

    body = item.get("body")
    description = plain_text(body)[:420] if isinstance(body, str) else ""
    title_words = set(words(title))
    missing = set(required) - title_words
    if missing and any(not is_style(word) or not has_styles(padded_words(description), (word,)) for word in missing):
        return None

    link = urlsplit(raw_url)
    host = urlsplit(storefront.origin).netloc
    if (link.scheme, link.netloc) not in {("", ""), ("https", host)}:
        return None
    if not re.fullmatch(r"/products/[a-z0-9][a-z0-9_-]*/?", link.path):
        return None
    image = product_image_url(raw_image, storefront, width=640, allow_alias=True)
    if image is None:
        return None

    price = item.get("price_min", item.get("price"))
    highest_price = item.get("price_max", price)
    if not all(re.fullmatch(r"\d{1,7}(?:\.\d{1,2})?", str(value)) for value in (price, highest_price)):
        return None
    minimum, maximum = Decimal(str(price)), Decimal(str(highest_price))
    if minimum <= 0 or maximum < minimum:
        return None
    if limit is not None and (maximum > limit or (strict and maximum == limit)):
        return None

    missing_fit = [word for word in fit if word not in title_words | set(words(description))]
    tags = item.get("tags")
    tags = [tag.lower().strip() for tag in tags if isinstance(tag, str)] if isinstance(tags, list) else []
    audience_tags = _AUDIENCES.intersection(tags)
    if not audience_tags:
        title_audience = set(_TITLE_AUDIENCE.findall(title.strip().lower()))
        audience_tags = title_audience or ({storefront.audience} if storefront.audience else set())
    if audience and audience_tags and not audience_tags.intersection(audience | {"unisex"}):
        return None
    pre_order = any(tag.replace("-", "").replace(" ", "") == "preorder" for tag in tags)

    return Product(
        name=title.strip()[:180],
        brand=storefront.name,
        category=category_for(title_words),
        description=description,
        price=float(minimum),
        max_price=maximum,
        priceFrom=minimum != maximum,
        preOrder=pre_order,
        policies={label: storefront.origin + path for label, path in storefront.policies},
        fitNote=f"Listing does not confirm: {', '.join(missing_fit)}." if missing_fit else "",
        image=image,
        ratio=0.75,
        url=storefront.origin + link.path.rstrip("/"),
    )


def fetch_products(storefront: Storefront, query: str) -> list:
    params = urlencode({
        "q": query,
        "resources[type]": "product",
        "resources[limit]": RESULT_LIMIT,
        "resources[options][unavailable_products]": "hide",
    })
    request = Request(f"{storefront.origin}/search/suggest.json?{params}", headers={"Accept": "application/json"})
    with urlopen(request, timeout=8) as response:
        raw = response.read(MAX_RESPONSE_BYTES + 1)
    if len(raw) > MAX_RESPONSE_BYTES:
        raise ValueError("Storefront response too large")
    products = json.loads(raw)["resources"]["results"]["products"]
    if not isinstance(products, list):
        raise ValueError("Unexpected storefront response")
    return products[:RESULT_LIMIT]


def search_storefront(
    storefront: Storefront, keywords: list[str], fit: list[str], limit: Decimal | None, strict: bool,
    audience: set[str], *, match_keywords: bool,
) -> list[Product] | None:
    try:
        entries = fetch_products(storefront, " ".join(keywords or fit))
    except (OSError, KeyError, TypeError, ValueError):
        return None
    products = {}
    for entry in entries:
        try:
            product = normalize_product(
                storefront, entry, keywords if match_keywords else [], fit, limit, strict, audience,
            )
        except ValueError:
            continue
        if product:
            products.setdefault(product.url, product)
    return sorted(products.values(), key=lambda product: bool(product.fitNote))


def named_storefronts(query: str) -> tuple[tuple[Storefront, ...], str]:
    named = tuple(storefront for storefront in STOREFRONTS if storefront.mention.search(query))
    for storefront in named:
        query = storefront.mention.sub(" ", query)
    return named, query


def saved_store_entries(user_id: UUID, store_id: UUID | None = None) -> list[tuple[str, str]]:
    statement = select(SavedStore.name, SavedStore.website_url).where(SavedStore.user_id == user_id).order_by(
        SavedStore.created_at.desc(), SavedStore.id.desc()
    )
    if store_id is not None:
        statement = statement.where(SavedStore.id == store_id)
    with Session(get_engine()) as session:
        return [(name, url) for name, url in session.execute(statement)]


def saved_store_urls(user_id: UUID) -> list[str]:
    return [url for _, url in saved_store_entries(user_id)]


def additional_stores(entries: list[tuple[str, str]]) -> dict[str, str]:
    stores = {}
    for name, url in entries:
        domain = store_domain(url)
        if domain and not catalog_for_url(url):
            stores.setdefault(domain, name)
    return stores


async def web_store_results(stores: dict[str, str], query: str | None = None) -> SearchResults:
    result = SearchResults(products=[], budgetApplied=False, searchedStores=[], unavailableStores=[])
    if not stores:
        return result
    slots = asyncio.Semaphore(4)

    async def fetch(domain: str):
        async with slots:
            return await asyncio.to_thread(search_store_pages, domain, query or discovery_query(domain, stores[domain]))

    tasks = [asyncio.create_task(fetch(domain)) for domain in stores]
    try:
        _, pending = await asyncio.wait(tasks, timeout=17.0)
        if pending:
            logger.warning("Saved store lookup deadline reached for %d of %d stores", len(pending), len(tasks))
        batches = []
        for name, task in zip(stores.values(), tasks):
            rows = task.result() if task.done() else None
            if rows is None:
                result.unavailableStores.append(name)
                continue
            result.searchedStores.append(name)
            batches.append([
                StoreListing(name=title, brand=name, category=category_for(set(words(title))), url=url, image=image)
                for title, url, image in rows
            ])
        result.webListings = [item for row in zip_longest(*batches) for item in row if item]
        return result
    finally:
        for task in tasks:
            if not task.done():
                task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)


def merge_store_results(catalog: SearchResults, web: SearchResults) -> SearchResults:
    catalog.webListings = web.webListings
    catalog.searchedStores = list(dict.fromkeys([*catalog.searchedStores, *web.searchedStores]))
    catalog.unavailableStores = [
        name for name in dict.fromkeys([*catalog.unavailableStores, *web.unavailableStores])
        if name not in catalog.searchedStores
    ]
    return catalog


def saved_product_urls(user_id: UUID, urls: list[str]) -> set[str]:
    if not urls:
        return set()
    statement = (
        owned_products(user_id).with_only_columns(CollectionProduct.product_url)
        .where(CollectionProduct.product_url.in_(urls))
    )
    with Session(get_engine()) as session:
        return set(session.scalars(statement))


async def search_live(
    storefronts: tuple[Storefront, ...], keywords: list[str], fit: list[str], limit: Decimal | None, strict: bool,
    *, query: str, match_keywords: bool,
) -> SearchResults:
    if not keywords and not fit:
        return SearchResults(products=[], budgetApplied=limit is not None, searchedStores=[], unavailableStores=[])

    audience = set(_AUDIENCE_PATTERN.findall(query.lower()))
    batches = await asyncio.gather(*(
        asyncio.to_thread(
            search_storefront, storefront, keywords, fit, limit, strict, audience, match_keywords=match_keywords,
        )
        for storefront in storefronts
    ))
    searched = [storefront.name for storefront, batch in zip(storefronts, batches) if batch is not None]
    unavailable = [storefront.name for storefront, batch in zip(storefronts, batches) if batch is None]
    products = [product for row in zip_longest(*(batch or [] for batch in batches)) for product in row if product]
    return SearchResults(
        products=sorted(products, key=lambda product: bool(product.fitNote)) if match_keywords else products,
        budgetApplied=limit is not None,
        searchedStores=searched,
        unavailableStores=unavailable,
    )


@router.post("/listing-images")
def store_listing_images(
    payload: ListingImagesRequest,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    response: Response,
) -> dict[str, str]:
    domains = {domain for website in saved_store_urls(current_user.id) if (domain := store_domain(website))}
    response.headers["Cache-Control"] = "no-store"
    return listing_images(payload.urls, domains)


@router.get("/product", response_model=ProductDetails)
def product_details(
    response: Response,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    url: str = Query(min_length=1, max_length=512),
) -> ProductDetails:
    store = catalog_for_url(url)
    if store is None:
        raise HTTPException(status_code=404, detail="Product is unavailable.")
    link = urlsplit(url)
    path = link.path.rstrip("/")
    if link.scheme != "https" or link.netloc != urlsplit(store.origin).netloc or not PRODUCT_PATH.fullmatch(path):
        raise HTTPException(status_code=404, detail="Product is unavailable.")
    if not any(catalog_for_url(saved_url) == store for saved_url in saved_store_urls(current_user.id)):
        raise HTTPException(status_code=404, detail="Product is unavailable.")
    response.headers["Cache-Control"] = "no-store"
    try:
        return fetch_product_details(store, path)
    except (OSError, ValueError):
        raise HTTPException(status_code=502, detail="Product details are temporarily unavailable.") from None


@router.get("/search", response_model=SearchResults)
async def search(
    response: Response,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    q: str = Query(min_length=1, max_length=120),
) -> SearchResults:
    response.headers["Cache-Control"] = "no-store"
    return await search_saved_stores(q, current_user.id, use_ai=False)


@router.get("/feed", response_model=SearchResults)
async def discovery_feed(
    response: Response,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
) -> SearchResults:
    response.headers["Cache-Control"] = "no-store"
    return await discover_saved_stores(current_user.id)


class DiscoveryStoreUnavailable(Exception):
    pass


@lru_cache(maxsize=192)
def discovery_batch(store: Storefront, term: str, _cache_window: int) -> tuple[Product, ...]:
    batch = search_storefront(store, term.split(), [], None, False, set(), match_keywords=False)
    if batch is None:
        raise DiscoveryStoreUnavailable
    return tuple(batch)


async def discover_saved_stores(user_id: UUID, *, store_id: UUID | None = None) -> SearchResults:
    entries = await asyncio.to_thread(saved_store_entries, user_id, store_id)
    stores = tuple(dict.fromkeys(catalog for _, url in entries if (catalog := catalog_for_url(url))))
    web_stores = additional_stores(entries)
    if not stores and not web_stores:
        return SearchResults(
            products=[], budgetApplied=False, searchedStores=[], unavailableStores=[],
            scope="no_catalogs" if entries else "no_stores",
        )

    jobs = [(store, term) for store in stores for term in store.discovery_terms]
    slots = asyncio.Semaphore(8)
    window = int(monotonic() // 600)

    async def lookup(store: Storefront, term: str):
        async with slots:
            try:
                return await asyncio.to_thread(discovery_batch, store, term, window)
            except DiscoveryStoreUnavailable:
                return None

    batches, web = await asyncio.gather(
        asyncio.gather(*(lookup(store, term) for store, term in jobs)),
        web_store_results(web_stores),
    )
    searched = {store.name for (store, _), batch in zip(jobs, batches) if batch is not None}
    by_store: dict[Storefront, dict[str, Product]] = {store: {} for store in stores}
    for (store, _), batch in zip(jobs, batches):
        for product in batch or []:
            by_store[store].setdefault(product.url, product)

    # A store catalog can fail or return no sellable items. Try indexed products for that store.
    fallback_stores = {store_domain(store.origin): store.name for store, items in by_store.items() if not items}
    if fallback_stores:
        fallback = await web_store_results(fallback_stores)
        web.webListings.extend(fallback.webListings)
        web.searchedStores.extend(fallback.searchedStores)
        web.unavailableStores.extend(fallback.unavailableStores)

    catalog_products = [
        product for row in zip_longest(*(items.values() for items in by_store.values()))
        for product in row if product is not None
    ]
    seen = set()
    if store_id is None:
        seen = await asyncio.to_thread(
            saved_product_urls, user_id, [item.url for item in [*catalog_products, *web.webListings]],
        )
    web.webListings = [item for item in web.webListings if item.url not in seen]
    result = merge_store_results(SearchResults(
        products=[], budgetApplied=False, searchedStores=[store.name for store in stores if store.name in searched],
        unavailableStores=[store.name for store in stores if store.name not in searched],
    ), web)
    candidates = [product for product in catalog_products if product.url not in seen]
    if store_id is not None:
        result.products = candidates
        return result
    if not candidates:
        return result

    popular = await asyncio.to_thread(popular_product_urls, [product.url for product in candidates])
    products = {
        index: product.model_copy(update={"popular": product.url in popular})
        for index, product in enumerate(candidates, start=1)
    }
    provider = load_assistant_provider("gemini")
    ranked: dict[int, Product] = {}
    if provider and provider.api_key:
        context = await asyncio.to_thread(load_shopping_context, user_id)
        if any(context.values()):
            ranking = await rank_discovery(provider, context, [
                {
                    "id": identifier, "name": item.name, "store": item.brand, "category": item.category,
                    "price_inr": item.price, "description": item.description[:140],
                    "popular": item.popular, "pre_order": item.preOrder,
                }
                for identifier, item in list(products.items())[:DISCOVERY_RANK_LIMIT]
            ])
            if ranking is not None:
                for match in ranking.matches:
                    if 1 <= match.id <= min(len(products), DISCOVERY_RANK_LIMIT) and match.id not in ranked:
                        ranked[match.id] = products[match.id].model_copy(update={"matchReason": match.reason})

    remaining = [product for identifier, product in products.items() if identifier not in ranked]
    result.products = [*ranked.values(), *sorted(remaining, key=lambda product: not product.popular)]
    result.searchMode = "ai" if ranked else "keyword"
    return result


@router.post("/search/ai", response_model=SearchResults)
async def search_with_ai(
    payload: AIQuery,
    response: Response,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
) -> SearchResults:
    response.headers["Cache-Control"] = "no-store"
    return await search_saved_stores(payload.q, current_user.id, use_ai=True)


async def search_saved_stores(query: str, user_id: UUID, *, use_ai: bool) -> SearchResults:
    entries = await asyncio.to_thread(saved_store_entries, user_id)
    catalogs = tuple(dict.fromkeys(catalog for _, url in entries if (catalog := catalog_for_url(url))))
    web_stores = additional_stores(entries)
    named, search_text = named_storefronts(query)
    named_web = {
        domain: name for domain, name in web_stores.items()
        if any(
            re.search(rf"(?<!\w){re.escape(alias)}(?!\w)", query, re.IGNORECASE)
            for alias in {name, re.sub(r"\s+india$", "", name, flags=re.I), domain.split(".")[0]}
            if len(alias) >= 2
        )
    }
    storefronts = tuple(store for store in catalogs if store in named or not (named or named_web))
    if named or named_web:
        web_stores = named_web
    required, fit, limit, strict = parse_query(search_text)
    if not storefronts and not web_stores:
        scope = "no_stores" if not entries else "retailer_not_saved" if named else "no_catalogs"
        return SearchResults(
            products=[], budgetApplied=limit is not None, searchedStores=[], unavailableStores=[], scope=scope,
        )

    async def native_results() -> SearchResults:
        return await search_native_catalogs(
            query, search_text, user_id, storefronts, required, fit, limit, strict, use_ai=use_ai,
        )

    # Indexed product links do not have reliable prices to check against a budget.
    if limit is not None or not web_stores:
        result = await native_results()
        result.unpricedStoresOmitted = limit is not None and bool(web_stores)
        return result
    native, web = await asyncio.gather(native_results(), web_store_results(web_stores, query))
    return merge_store_results(native, web)


async def search_native_catalogs(
    query: str, search_text: str, user_id: UUID, storefronts: tuple[Storefront, ...],
    required: list[str], fit: list[str], limit: Decimal | None, strict: bool, *, use_ai: bool,
) -> SearchResults:
    if not storefronts:
        return SearchResults(products=[], budgetApplied=limit is not None, searchedStores=[], unavailableStores=[])
    provider = load_assistant_provider("gemini") if use_ai and (required or fit) else None
    if provider and provider.api_key:
        products: dict[int, Product] = {}
        seen_urls: set[str] = set()
        searched: set[str] = set()
        unavailable: set[str] = set()
        tool_queries: set[tuple[str, ...]] = set()

        async def search_catalogs(phrase: str) -> dict:
            _, phrase = named_storefronts(phrase)
            terms, planned_fit, _, _ = parse_query(phrase)
            terms = [term for term in terms if not term.isdigit()]
            keywords = tuple(sorted(terms or planned_fit))
            if not keywords or keywords in tool_queries:
                return {"products": [], "repeated_or_empty_query": True}
            tool_queries.add(keywords)
            batch = await search_live(
                storefronts, terms or planned_fit, fit, limit, strict, query=search_text, match_keywords=False,
            )
            searched.update(batch.searchedStores)
            unavailable.update(batch.unavailableStores)
            new_products = []
            for product in batch.products:
                if product.url in seen_urls:
                    continue
                identifier = len(products) + 1
                seen_urls.add(product.url)
                products[identifier] = product
                new_products.append({
                    "id": identifier,
                    "name": product.name,
                    "store": product.brand,
                    "description": product.description[:240],
                    "price_inr": product.price,
                    "highest_variant_price_inr": float(product.max_price) if product.priceFrom else product.price,
                    "fit_note": product.fitNote,
                    "pre_order": product.preOrder,
                })
                if len(new_products) == AGENT_BATCH_LIMIT:
                    break
            return {"products": new_products, "unavailable_stores": batch.unavailableStores}

        context = await asyncio.to_thread(load_shopping_context, user_id)
        context["stores"] = [store.name for store in storefronts]
        ranking = await run_search_agent(provider, query, context, search_catalogs)
        if searched:
            ranked_products = []
            seen_ids = set()
            if ranking is not None:
                for match in ranking.matches:
                    if match.id in products and match.id not in seen_ids:
                        ranked_products.append(products[match.id].model_copy(update={"matchReason": match.reason}))
                        seen_ids.add(match.id)
            ranked = ranking is not None and (not ranking.matches or bool(ranked_products))
            return SearchResults(
                products=ranked_products if ranked else list(products.values()),
                budgetApplied=limit is not None,
                searchedStores=[store.name for store in storefronts if store.name in searched],
                unavailableStores=[store.name for store in storefronts if store.name in unavailable and store.name not in searched],
                searchMode="ai" if ranked else "keyword",
            )
    return await search_live(
        storefronts, required, fit, limit, strict, query=search_text, match_keywords=True,
    )
