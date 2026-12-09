import logging
import os
import re
from functools import lru_cache
from time import monotonic
from urllib.parse import urlsplit, urlunsplit

import httpx2 as httpx
from pydantic import BaseModel

logger = logging.getLogger(__name__)
HOST = re.compile(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}")
PRODUCT_PATH = re.compile(
    r"/(?:products?|p|dp|pdp|ip|item)/[^/]+|/productpage\.\d+\.html$|-p\d+\.html$",
    re.IGNORECASE,
)
MANYAVAR_PRODUCT = re.compile(r"/en-in/[^/]+/[^/]+/[a-z]{1,8}\d{5,}\.html$", re.I)
DISCOVERY_QUERIES = {
    "manyavar.com": "Manyavar kurta pajama sets sherwani individual product buy India",
    "hm.com": "H&M India cotton T-shirts shirts trousers productpage buy",
    "zara.com": "Zara India T-shirts shirts trousers new arrivals individual product",
    "vastramay.com": "Vastramay kurta sets sherwani individual product buy India",
    "shopfreezestudios.com": "Freeze Studios graphic tee hoodie individual product buy",
}
NON_PRODUCT_SEGMENT = re.compile(
    r"(?:collections?|categories|category|search|cart|checkout|account|blogs?|news|policies|pages|help|"
    r"shipping|returns|stores|store-locator|about|contact|privacy|terms)(?:[._-].*)?$", re.I,
)
PRICE = re.compile(r"(?:₹|\bINR\b|\bRs\.?(?=\s|\d)|\bUSD\b|\bGBP\b|\bEUR\b|[$£€])\s*\d[\d,.]*", re.I)
ITEM_ACTION = re.compile(
    r"\b(?:add to (?:cart|bag|basket)|buy now|sold out|out of stock|in stock|product (?:details|description)|"
    r"select (?:size|colou?r)|sku)\b", re.I,
)
WWW_PREFIX = re.compile(r"^www\d*\.")


class StoreListing(BaseModel):
    name: str
    brand: str
    category: str
    url: str
    image: str | None = None


def public_url(raw: object):
    if not isinstance(raw, str) or len(raw) > 1000:
        return None
    try:
        link = urlsplit(raw)
    except ValueError:
        return None
    host = link.hostname or ""
    if (
        link.scheme != "https" or link.netloc.lower() != host or not HOST.fullmatch(host)
        or host.endswith((".local", ".internal", ".localhost", ".test", ".invalid", ".example"))
    ):
        return None
    return link


def store_domain(website: str) -> str | None:
    # Saved stores can have HTTP homepages. Search results must still be HTTPS.
    link = public_url("https://" + website[7:] if website.startswith("http://") else website)
    return WWW_PREFIX.sub("", link.hostname) if link else None


def product_page(path: str, domain: str, snippet: object) -> bool:
    if PRODUCT_PATH.search(path) or (domain == "manyavar.com" and MANYAVAR_PRODUCT.fullmatch(path)):
        return True
    parts = [part for part in path.split("/") if part]
    # Other storefronts use custom paths. Require item-specific text and a non-navigation URL.
    if not parts or any(NON_PRODUCT_SEGMENT.fullmatch(part) for part in parts):
        return False
    slug = parts[-1]
    return bool(
        re.search(r"[-_\d]", slug) and isinstance(snippet, str)
        and PRICE.search(snippet) and ITEM_ACTION.search(snippet)
    )


def discovery_query(domain: str, store_name: str) -> str:
    return DISCOVERY_QUERIES.get(domain, f"{store_name} official shop individual product pages buy online")


def product_image(images: object, *, domain: str = "") -> str | None:
    for entry in images if isinstance(images, list) else ():
        source = entry.get("url") if isinstance(entry, dict) else entry
        link = public_url(source)
        if not link or re.search(r"logo|favicon|sprite|placeholder|banner|payment", link.path, re.I):
            continue
        if domain == "hm.com" and (
            link.hostname not in {"image.hm.com", "lp2.hm.com"}
            or not link.path.startswith(("/assets/hm/", "/hmgoepprod"))
        ):
            continue
        return source
    return None


def listing_identity(url: object) -> tuple[str, str] | None:
    link = public_url(url)
    if not link or link.query or link.fragment or not product_page(
        link.path, WWW_PREFIX.sub("", link.hostname), None,
    ):
        return None
    return WWW_PREFIX.sub("", link.hostname), link.path.rstrip("/")


def product_rows(results: list, domain: str) -> tuple:
    rows = {}
    for result in results:
        if not isinstance(result, dict):
            continue
        link = public_url(result.get("url"))
        title = result.get("title")
        if (
            not link or WWW_PREFIX.sub("", link.hostname) != domain
            or not product_page(link.path, domain, result.get("content"))
            or not isinstance(title, str) or not title.strip()
        ):
            continue
        title = re.split(r"\s+[|–—]\s+", title.strip(), maxsplit=1)[0][:160].strip()
        if not title:
            continue
        url = urlunsplit((link.scheme, link.netloc, link.path.rstrip("/"), "", ""))
        image = product_image(result.get("images"), domain=domain)
        rows.setdefault(url, (title, url, image))
        if len(rows) == 12:
            break
    return tuple(rows.values())


class StoreSearchUnavailable(Exception):
    pass


def request_store_pages(key: str, domain: str, query: str, *, images: bool) -> list:
    response = httpx.post(
        "https://api.tavily.com/search",
        headers={"Authorization": f"Bearer {key}"},
        json={
            "query": query, "include_domains": [domain],
            "search_depth": "basic", "max_results": 16, "include_images": images,
            "include_answer": False, "include_raw_content": False,
        },
        timeout=5.0 if images else 8.0,
    )
    response.raise_for_status()
    payload = response.json()
    results = payload.get("results") if isinstance(payload, dict) else None
    if not isinstance(results, list):
        logger.warning("Saved store lookup received an invalid results payload")
        raise StoreSearchUnavailable
    return results


def basic_lookup_needed(error: httpx.HTTPError) -> bool:
    return isinstance(error, httpx.TimeoutException) or (
        isinstance(error, httpx.HTTPStatusError) and error.response.status_code in {400, 422}
    )


@lru_cache(maxsize=256)
def query_store(domain: str, query: str, _cache_window: int) -> tuple:
    key = os.getenv("TAVILY_API_KEY", "").strip()
    if not key:
        logger.warning("Saved store lookup unavailable: TAVILY_API_KEY is empty")
        raise StoreSearchUnavailable
    # Both attempts are limited to the saved domain. Do not retry quota or credential errors.
    try:
        try:
            results = request_store_pages(key, domain, query, images=True)
        except httpx.HTTPError as error:
            if not basic_lookup_needed(error):
                raise
            logger.info("Retrying saved store lookup without images")
            results = request_store_pages(key, domain, query, images=False)
    except httpx.HTTPStatusError as error:
        logger.warning("Saved store lookup returned HTTP %s", error.response.status_code)
        raise StoreSearchUnavailable from None
    except (httpx.HTTPError, ValueError) as error:
        logger.warning("Saved store lookup failed: %s", type(error).__name__)
        raise StoreSearchUnavailable from None
    return product_rows(results, domain)


def search_store_pages(domain: str, query: str) -> tuple | None:
    try:
        return query_store(domain, query, int(monotonic() // 900))
    except StoreSearchUnavailable:
        return None

@lru_cache(maxsize=192)
def extract_listing_images(urls: tuple[str, ...], _cache_window: int) -> dict[str, str]:
    key = os.getenv("TAVILY_API_KEY", "").strip()
    if not key or not urls:
        return {}
    requested = {listing_identity(url): url for url in urls}
    try:
        response = httpx.post(
            "https://api.tavily.com/extract",
            headers={"Authorization": f"Bearer {key}"},
            json={"urls": list(urls), "extract_depth": "basic", "include_images": True, "timeout": 6},
            timeout=8.0,
        )
        response.raise_for_status()
        payload = response.json()
    except (httpx.HTTPError, ValueError) as error:
        logger.info("Saved store photo lookup failed: %s", type(error).__name__)
        return {}
    results = payload.get("results") if isinstance(payload, dict) else None
    photos = {}
    for row in results if isinstance(results, list) else ():
        if not isinstance(row, dict):
            continue
        identity = listing_identity(row.get("url"))
        if identity is None or identity not in requested:
            continue
        domain, _ = identity
        image = product_image(row.get("images"), domain=domain)
        if image:
            photos[requested[identity]] = image
    return photos


def listing_images(urls: list[str], domains: set[str]) -> dict[str, str]:
    # The browser never chooses a provider destination or fetch target outside saved stores.
    safe = {
        url for url in urls
        if (identity := listing_identity(url)) is not None and identity[0] in domains
    }
    return extract_listing_images(tuple(sorted(safe)), int(monotonic() // 600))
