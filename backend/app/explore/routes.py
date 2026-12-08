import asyncio
import html
import json
import re
from collections import defaultdict
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID
from urllib.parse import urlencode, urlsplit, urlunsplit
from urllib.request import Request, urlopen

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.current_user import CurrentUser, get_current_user
from app.collections.history import recent_saved_products
from app.explore.ranking import (
    color_words, has_styles, is_style, padded_words, preference_score,
    preferences_for_query, saved_product_traits, saved_signal_groups,
)
from app.explore.search_agent import FIT_OPTIONS, request_search_tool
from app.database import get_engine
from app.preferences.profile import PreferenceProfile, load_preferences
from app.stores.catalogs import STOREFRONTS, Storefront, catalog_for_url
from app.stores.models import SavedStore

router = APIRouter(prefix="/api/explore", tags=["explore"])

SHOPIFY_CDN = "cdn.shopify.com"
RESULT_LIMIT = 10
MAX_RESPONSE_BYTES = 1_000_000


_BUDGET = re.compile(
    r"\b(?P<comparison>under|below|less\s+than|up\s+to|at\s+most|max(?:imum)?|budget(?:\s+(?:is|of))?)"
    r"\s+(?:₹|INR\s*|Rs\.?\s*)?\s*(?P<amount>\d+(?:,\d{2,3})*(?:\.\d{1,2})?)"
    r"\s*(?P<thousands>k\b)?(?:\s*(?:rupees|INR)\b)?(?!\d|[.,]\d)",
    re.IGNORECASE,
)
_STOP_WORDS = set("a an and buy find for from i looking me my or please show some the to want with".split())
_FITS = set(FIT_OPTIONS)
_AUDIENCES = {"men", "women", "boys", "girls", "unisex"}
_AUDIENCE_PATTERN = re.compile(r"\b(men|women|boys|girls|unisex)(?:['’]s|s)?\b", re.I)
_TITLE_AUDIENCE = re.compile(r"^(?:hoc\s+)?(men|women|boys|girls|unisex)(?:['’]s|s)?\b", re.I)
_TEE_PATTERN = re.compile(r"\bt[- ]?shirts?\b")
_BUDGET_CUE = re.compile(r"\b(?:budget|spend|afford|got|have)\b|₹|\b(?:inr|rs|rupees)\b", re.I)
_AMOUNT = re.compile(r"(?<![\w.,])(?P<amount>\d+(?:,\d{2,3})*(?:\.\d{1,2})?)(?:\s*(?P<thousands>k\b))?(?!\w|[.,]\d)", re.I)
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
    fitNote: str = ""
    image: str
    ratio: float
    url: str
    max_price: Decimal | None = Field(default=None, exclude=True)


class SearchResults(BaseModel):
    products: list[Product]
    budgetApplied: bool
    searchedStores: list[str]
    unavailableStores: list[str]
    searchMode: Literal["keyword", "ai"] = "keyword"
    scope: Literal["saved", "no_stores", "no_catalogs", "retailer_not_saved"] = "saved"
    rankedWithPreferences: bool = False
    rankedWithSaves: bool = False


class AIQuery(BaseModel):
    q: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


def words(value: str) -> list[str]:
    value = _TEE_PATTERN.sub("tee", value.lower())
    return [_PLURALS.get(word, word) for word in re.findall(r"[a-z0-9]+", value)]


def parse_query(query: str) -> tuple[list[str], list[str], Decimal | None, bool]:
    budgets = list(_BUDGET.finditer(query))
    limits = [
        (
            Decimal(budget["amount"].replace(",", "")) * (1000 if budget["thousands"] else 1),
            " ".join(budget["comparison"].lower().split()) in {"under", "below", "less than"},
        )
        for budget in budgets
    ]
    limit, strict = min(limits, key=lambda item: (item[0], not item[1])) if limits else (None, False)
    search_text = _AUDIENCE_PATTERN.sub(" ", _BUDGET.sub(" ", query))
    terms = list(dict.fromkeys(word for word in words(search_text) if word not in _STOP_WORDS))
    required = [word for word in terms if word not in _FITS]
    fit = [word for word in terms if word in _FITS]
    return required, fit, limit, strict


def plain_text(value: str) -> str:
    return " ".join(html.unescape(re.sub(r"<[^>]*>", " ", value)).split())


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
    image = urlsplit(raw_image)
    host = urlsplit(storefront.origin).netloc
    if (link.scheme, link.netloc) not in {("", ""), ("https", host)}:
        return None
    if not re.fullmatch(r"/products/[a-z0-9][a-z0-9_-]*/?", link.path):
        return None
    if not image.scheme:
        if image.netloc in {host, SHOPIFY_CDN}:
            image = image._replace(scheme="https")
        elif not image.netloc and image.path.startswith("/cdn/shop/"):
            image = image._replace(scheme="https", netloc=host)
    store_image = image.netloc == host and image.path.startswith("/cdn/shop/")
    if image.scheme != "https" or (image.netloc != SHOPIFY_CDN and not store_image):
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
        fitNote=f"Listing does not confirm: {', '.join(missing_fit)}." if missing_fit else "",
        image=urlunsplit((image.scheme, image.netloc, image.path, urlencode({"width": 640}), "")),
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
    storefront: Storefront, required: list[str], fit: list[str], limit: Decimal | None, strict: bool, audience: set[str]
) -> list[Product] | None:
    try:
        entries = fetch_products(storefront, " ".join(required or fit))
    except (OSError, KeyError, TypeError, ValueError):
        return None
    products = {}
    for entry in entries:
        try:
            product = normalize_product(storefront, entry, required, fit, limit, strict, audience)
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


def saved_store_urls(user_id: UUID) -> list[str]:
    statement = select(SavedStore.website_url).where(SavedStore.user_id == user_id).order_by(
        SavedStore.created_at.desc(), SavedStore.id.desc()
    )
    with Session(get_engine()) as session:
        return list(session.scalars(statement))


async def search_live(
    storefronts: tuple[Storefront, ...], required: list[str], fit: list[str], limit: Decimal | None, strict: bool,
    *, query: str, profile: PreferenceProfile, saved_products: list[tuple[str, str]],
) -> SearchResults:
    if not required and not fit:
        return SearchResults(products=[], budgetApplied=limit is not None, searchedStores=[], unavailableStores=[])

    audience = set(_AUDIENCE_PATTERN.findall(query.lower()))
    batches = await asyncio.gather(*(
        asyncio.to_thread(search_storefront, storefront, required, fit, limit, strict, audience)
        for storefront in storefronts
    ))
    searched = [storefront.name for storefront, batch in zip(storefronts, batches) if batch is not None]
    unavailable = [storefront.name for storefront, batch in zip(storefronts, batches) if batch is None]
    if not searched:
        raise HTTPException(status_code=503, detail="Live store search is temporarily unavailable.")

    preferences = preferences_for_query(profile, query, budget_specified=limit is not None, fit_specified=bool(fit))
    groups = saved_signal_groups(profile, query, bool(fit))
    saved_by_category = defaultdict(list)
    for url, name in saved_products:
        category = category_for(set(words(name)))
        traits = saved_product_traits(name, "", groups)
        if traits and category != "Other":
            saved_by_category[category].append((url, traits))

    ranked = []
    for batch in batches:
        for position, product in enumerate(batch or []):
            score = preference_score(preferences, product.name, product.description, product.max_price)
            ranked.append((position, score, product))
    ranked.sort(key=lambda match: (bool(match[2].fitNote), -match[1], match[0]))

    ranked_with_saves = False
    if saved_by_category:
        baseline = [product.url for _, _, product in ranked]

        def compare_saved(match: tuple[int, int, Product]) -> tuple[bool, int, int]:
            _, score, product = match
            peers = saved_by_category.get(product.category, [])
            traits = saved_product_traits(product.name, product.description, groups) if peers else set()
            overlap = max((len(traits & saved) for url, saved in peers if url != product.url), default=0)
            return bool(product.fitNote), -score, -overlap

        ranked.sort(key=compare_saved)
        ranked_with_saves = baseline != [product.url for _, _, product in ranked]
    return SearchResults(
        products=[product for _, _, product in ranked],
        budgetApplied=limit is not None,
        searchedStores=searched,
        unavailableStores=unavailable,
        rankedWithPreferences=any(score > 0 for _, score, _ in ranked),
        rankedWithSaves=ranked_with_saves,
    )


@router.get("/search", response_model=SearchResults)
async def search(
    response: Response,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    q: str = Query(min_length=1, max_length=120),
) -> SearchResults:
    response.headers["Cache-Control"] = "no-store"
    return await search_saved_stores(q, current_user.id, use_ai=False)


@router.post("/search/ai", response_model=SearchResults)
async def search_with_ai(
    payload: AIQuery,
    response: Response,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
) -> SearchResults:
    response.headers["Cache-Control"] = "no-store"
    return await search_saved_stores(payload.q, current_user.id, use_ai=True)


async def search_saved_stores(query: str, user_id: UUID, *, use_ai: bool) -> SearchResults:
    urls = await asyncio.to_thread(saved_store_urls, user_id)
    catalogs = tuple(dict.fromkeys(catalog for url in urls if (catalog := catalog_for_url(url))))
    named, search_text = named_storefronts(query)
    storefronts = tuple(store for store in catalogs if not named or store in named)
    required, fit, limit, strict = parse_query(search_text)
    if not storefronts:
        scope = "no_stores" if not urls else "no_catalogs" if not catalogs else "retailer_not_saved"
        return SearchResults(
            products=[], budgetApplied=limit is not None, searchedStores=[], unavailableStores=[], scope=scope,
        )

    mode = "keyword"
    plan = await asyncio.to_thread(request_search_tool, query) if use_ai and (required or fit) else None
    if plan:
        _, keywords = named_storefronts(plan.keywords)
        planned_terms, planned_fit, _, _ = parse_query(keywords)
        can_apply_plan = True
        if limit is None and _BUDGET_CUE.search(search_text):
            amounts = {
                Decimal(match["amount"].replace(",", "")) * (1000 if match["thousands"] else 1)
                for match in _AMOUNT.finditer(search_text)
            }
            if amounts:
                can_apply_plan = bool(plan.max_price_inr) and amounts == {Decimal(plan.max_price_inr)}
                if can_apply_plan:
                    limit, strict = Decimal(plan.max_price_inr), plan.exclusive
        if planned_terms and can_apply_plan:
            explicit_colors = [term for term in required if color_words(term)]
            explicit_styles = [term for term in required if is_style(term)]
            if explicit_colors:
                planned_terms = [term for term in planned_terms if not color_words(term)]
            if explicit_styles:
                planned_terms = [term for term in planned_terms if not is_style(term)]
            required = list(dict.fromkeys([*planned_terms, *explicit_colors, *explicit_styles]))
            fit = fit or list(dict.fromkeys([*planned_fit, *plan.fit]))
            mode = "ai"

    profile, saved_products = await asyncio.gather(
        asyncio.to_thread(load_preferences, user_id),
        asyncio.to_thread(recent_saved_products, user_id),
    )
    result = await search_live(
        storefronts, required, fit, limit, strict, query=search_text, profile=profile, saved_products=saved_products,
    )
    result.searchMode = mode
    return result
