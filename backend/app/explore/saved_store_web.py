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


def product_rows(results: list, domain: str) -> tuple:
    rows = {}
    for result in results:
        if not isinstance(result, dict):
            continue
        link = public_url(result.get("url"))
        title = result.get("title")
        if (
            not link or WWW_PREFIX.sub("", link.hostname) != domain
            or not PRODUCT_PATH.search(link.path)
            or not isinstance(title, str) or not title.strip()
        ):
            continue
        title = re.split(r"\s+[|–—]\s+", title.strip(), maxsplit=1)[0][:160].strip()
        if not title:
            continue
        url = urlunsplit((link.scheme, link.netloc, link.path.rstrip("/"), "", ""))
        image = None
        images = result.get("images")
        # Only consider images associated with this specific indexed product page.
        for entry in images if isinstance(images, list) else ():
            source = entry.get("url") if isinstance(entry, dict) else entry
            image_link = public_url(source)
            if image_link and not re.search(r"logo|favicon|sprite|placeholder|banner", image_link.path, re.I):
                image = source
                break
        rows.setdefault(url, (title, url, image))
        if len(rows) == 8:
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
            "search_depth": "basic", "max_results": 10, "include_images": images,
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
