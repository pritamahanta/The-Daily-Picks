import html
import json
import re
from decimal import Decimal
from urllib.parse import urlencode, urlsplit, urlunsplit
from urllib.request import Request, urlopen

from fastapi import APIRouter, HTTPException, Query, Response
from pydantic import BaseModel

router = APIRouter(prefix="/api/explore", tags=["explore"])

STOREFRONT = "https://www.5feet11.com"
SHOPIFY_CDN = "cdn.shopify.com"
RESULT_LIMIT = 10
MAX_RESPONSE_BYTES = 1_000_000

_BUDGET = re.compile(
    r"(?P<comparison>under|below|less\s+than|up\s+to|at\s+most|max(?:imum)?)"
    r"\s+(?:₹|INR\s*|Rs\.?\s*)?\s*(?P<amount>\d+(?:,\d{2,3})*(?:\.\d{1,2})?)"
    r"\s*(?P<thousands>k\b)?(?:\s*(?:rupees|INR)\b)?(?!\d|[.,]\d)",
    re.IGNORECASE,
)
_STOP_WORDS = set("a an buy find for i looking me please show some the to want with from 5feet11".split())
_FITS = {"boxy", "oversized", "cropped", "relaxed", "slim"}
_PLURALS = {
    "hoodies": "hoodie",
    "shirts": "shirt",
    "sweatshirts": "sweatshirt",
    "jackets": "jacket",
    "tees": "tee",
    "polos": "polo",
}


class Product(BaseModel):
    name: str
    brand: str = "5feet11"
    category: str
    description: str
    price: float
    priceFrom: bool
    preOrder: bool
    fitNote: str = ""
    image: str
    ratio: float
    url: str


class SearchResults(BaseModel):
    products: list[Product]
    budgetApplied: bool


def words(value: str) -> list[str]:
    return [_PLURALS.get(word, word) for word in re.findall(r"[a-z0-9]+", value.lower())]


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
    terms = list(dict.fromkeys(word for word in words(_BUDGET.sub(" ", query)) if word not in _STOP_WORDS))
    required = [word for word in terms if word not in _FITS]
    fit = [word for word in terms if word in _FITS]
    return required, fit, limit, strict


def plain_text(value: str) -> str:
    return " ".join(html.unescape(re.sub(r"<[^>]*>", " ", value)).split())


def category_for(title_words: set[str]) -> str:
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


def normalize_product(item: object, required: list[str], fit: list[str], limit: Decimal | None, strict: bool) -> Product | None:
    if not isinstance(item, dict) or item.get("available") is not True:
        return None
    title = item.get("title")
    raw_url = item.get("url")
    raw_image = item.get("image")
    if not all(isinstance(value, str) and value.strip() for value in (title, raw_url, raw_image)):
        return None

    title_words = set(words(title))
    if not set(required) <= title_words:
        return None

    link = urlsplit(raw_url)
    image = urlsplit(raw_image)
    if link.netloc or link.scheme or not re.fullmatch(r"/products/[a-z0-9][a-z0-9-]*/?", link.path):
        return None
    if image.scheme != "https" or image.netloc != SHOPIFY_CDN:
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

    body = item.get("body")
    description = plain_text(body)[:420] if isinstance(body, str) else ""
    missing_fit = [word for word in fit if word not in title_words | set(words(description))]
    tags = item.get("tags")
    pre_order = isinstance(tags, list) and any(
        isinstance(tag, str) and tag.lower().replace("-", "").replace(" ", "") == "preorder" for tag in tags
    )

    return Product(
        name=title.strip()[:180],
        category=category_for(title_words),
        description=description,
        price=float(minimum),
        priceFrom=minimum != maximum,
        preOrder=pre_order,
        fitNote=f"Listing does not confirm: {', '.join(missing_fit)}." if missing_fit else "",
        image=urlunsplit((image.scheme, image.netloc, image.path, urlencode({"width": 640}), "")),
        ratio=0.75,
        url=STOREFRONT + link.path.rstrip("/"),
    )


def fetch_products(query: str) -> list:
    params = urlencode({
        "q": query,
        "resources[type]": "product",
        "resources[limit]": RESULT_LIMIT,
        "resources[options][unavailable_products]": "hide",
    })
    request = Request(f"{STOREFRONT}/search/suggest.json?{params}", headers={"Accept": "application/json"})
    with urlopen(request, timeout=8) as response:
        raw = response.read(MAX_RESPONSE_BYTES + 1)
    if len(raw) > MAX_RESPONSE_BYTES:
        raise ValueError("Storefront response too large")
    products = json.loads(raw)["resources"]["results"]["products"]
    if not isinstance(products, list):
        raise ValueError("Unexpected storefront response")
    return products[:RESULT_LIMIT]


@router.get("/search", response_model=SearchResults)
def search(response: Response, q: str = Query(min_length=1, max_length=120)) -> SearchResults:
    required, fit, limit, strict = parse_query(q)
    if not required and not fit:
        return SearchResults(products=[], budgetApplied=limit is not None)
    try:
        entries = fetch_products(" ".join(required or fit))
        products = {}
        for entry in entries:
            if product := normalize_product(entry, required, fit, limit, strict):
                products.setdefault(product.url, product)
    except (OSError, KeyError, TypeError, ValueError):
        raise HTTPException(status_code=503, detail="Live store search is temporarily unavailable.") from None
    response.headers["Cache-Control"] = "public, max-age=90"
    return SearchResults(
        products=sorted(products.values(), key=lambda product: bool(product.fitNote)),
        budgetApplied=limit is not None,
    )
