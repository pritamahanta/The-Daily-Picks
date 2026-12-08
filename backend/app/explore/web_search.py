import logging
import os
import re
from typing import Literal
from urllib.parse import urlsplit, urlunsplit

import httpx2 as httpx
from pydantic import BaseModel, Field

from app.explore.search_agent import request_search_tool

logger = logging.getLogger(__name__)

_PRODUCT_PATH = re.compile(
    r"/(?:products?|p|dp|pdp|ip)/[^/]+|/buy/?$|/productpage\.\d+\.html$|-p\d+\.html$",
    re.IGNORECASE,
)
_HOSTNAME = re.compile(r"(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}", re.IGNORECASE)
_RETAILERS = (
    "myntra.com", "ajio.com", "hm.com", "uniqlo.com", "5feet11.com", "bonkerscorner.com", "snitch.com",
    "libas.in", "houseofchikankari.in",
)
_COLLECTION_PATH = re.compile(
    r"/(?:collections|shop-by-product|c)/[^/]+|/(?:men|women)/tops/[^/]+|/(?:men|women)-[a-z-]+$",
    re.IGNORECASE,
)


class WebListing(BaseModel):
    name: str
    retailer: str
    url: str
    category: str | None = None


class WebSearchResults(BaseModel):
    status: Literal["ok", "disabled", "unavailable"]
    listings: list[WebListing]
    collections: list[WebListing] = Field(default_factory=list)


def listing_url(raw: str, *, collection: bool = False) -> str | None:
    try:
        link = urlsplit(raw)
        host = link.hostname
    except ValueError:
        return None
    if (
        link.scheme != "https" or not host or link.netloc.lower() != host
        or not _HOSTNAME.fullmatch(host)
    ):
        return None
    if collection:
        if not _COLLECTION_PATH.search(link.path) or not any(
            host == domain or host.endswith("." + domain) for domain in _RETAILERS
        ):
            return None
    elif not _PRODUCT_PATH.search(link.path):
        return None
    return urlunsplit(("https", host, link.path.rstrip("/"), link.query, ""))


def search_query(query: str) -> str:
    plan = request_search_tool(query)
    original_words = set(re.findall(r"[a-z0-9]+", query.lower()))
    keywords = re.findall(r"[a-z0-9]+", plan.keywords.lower()) if plan else []
    missing_keywords = list(dict.fromkeys(word for word in keywords if word not in original_words))
    return " ".join([query, *missing_keywords, "buy online India"])


def search_web(query: str) -> WebSearchResults:
    api_key = os.getenv("TAVILY_API_KEY", "").strip()
    if not api_key:
        return WebSearchResults(status="disabled", listings=[])

    try:
        response = httpx.post(
            "https://api.tavily.com/search",
            headers={"Authorization": f"Bearer {api_key}"},
            json={
                "query": search_query(query),
                "topic": "general",
                "country": "india",
                "search_depth": "basic",
                "auto_parameters": False,
                "include_answer": False,
                "include_raw_content": False,
                "include_domains": list(_RETAILERS),
                "include_domains_mode": "prefer",
                "max_results": 20,
            },
            timeout=12.0,
        )
        response.raise_for_status()
        payload = response.json()
        results = payload.get("results") if isinstance(payload, dict) else None
    except httpx.HTTPStatusError as error:
        logger.warning("Explore Tavily request returned HTTP %s", error.response.status_code)
        return WebSearchResults(status="unavailable", listings=[])
    except (httpx.HTTPError, ValueError) as error:
        logger.warning("Explore Tavily request failed: %s", type(error).__name__)
        return WebSearchResults(status="unavailable", listings=[])
    if not isinstance(results, list):
        return WebSearchResults(status="unavailable", listings=[])

    listings = {}
    collections = {}
    for entry in results:
        if not isinstance(entry, dict):
            continue
        title, source = entry.get("title"), entry.get("url")
        if not isinstance(title, str) or not title.strip() or not isinstance(source, str):
            continue
        url = listing_url(source)
        target = listings
        if not url and len(collections) < 5:
            url = listing_url(source, collection=True)
            target = collections
        if not url:
            continue
        location = urlsplit(url)
        retailer = location.netloc.removeprefix("www.")
        key = retailer + location.path
        target.setdefault(key, WebListing(name=title.strip()[:180], retailer=retailer, url=url))
        if len(listings) == 8:
            break
    return WebSearchResults(status="ok", listings=list(listings.values()), collections=list(collections.values()))
