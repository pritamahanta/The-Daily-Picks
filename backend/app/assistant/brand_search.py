import json
import logging
import os
import re
from dataclasses import dataclass
from urllib.parse import urlsplit, urlunsplit

import httpx2 as httpx

from app.assistant.progress import ReportProgress, ignore_progress

logger = logging.getLogger(__name__)
HOST = re.compile(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}")
LOCALE = re.compile(r"/(?:[a-z]{2,3}(?:[-_][a-z]{2})?)(?:/[a-z]{2})?/?$", re.I)
THIRD_PARTY_DOMAINS = (
    "amazon.in", "amazon.com", "flipkart.com", "myntra.com", "ajio.com", "meesho.com",
    "instagram.com", "facebook.com", "linkedin.com", "youtube.com", "reddit.com",
    "wikipedia.org", "pinterest.com", "trustpilot.com", "justdial.com", "linktr.ee",
)
MAX_RESPONSE_BYTES = 512 * 1024


@dataclass(frozen=True)
class BrandCandidate:
    title: str
    source_url: str
    storefront_url: str
    snippet: str


@dataclass(frozen=True)
class BrandSearch:
    candidates: tuple[BrandCandidate, ...] = ()
    available: bool = True


def candidate_from_result(result: object) -> BrandCandidate | None:
    if not isinstance(result, dict):
        return None
    title, url, content = result.get("title"), result.get("url"), result.get("content")
    if not isinstance(url, str) or len(url) > 512 or not isinstance(title, str) or not title.strip():
        return None
    try:
        link = urlsplit(url)
    except ValueError:
        return None
    host = link.hostname or ""
    if link.scheme != "https" or link.netloc.lower() != host or not HOST.fullmatch(host):
        return None
    if host.endswith((".local", ".internal", ".localhost", ".test", ".invalid", ".example")):
        return None
    if any(host == domain or host.endswith("." + domain) for domain in THIRD_PARTY_DOMAINS):
        return None
    # Keep a discovered locale homepage. Product/article paths are evidence only.
    path = link.path if LOCALE.fullmatch(link.path) else "/"
    storefront = urlunsplit(("https", host, path, "", ""))
    source = urlunsplit(("https", host, link.path or "/", "", ""))
    return BrandCandidate(title.strip()[:150], source, storefront, content[:420] if isinstance(content, str) else "")


def search_brand(name: str, *, report: ReportProgress = ignore_progress) -> BrandSearch:
    key = os.getenv("TAVILY_API_KEY", "").strip()
    if not key:
        return BrandSearch(available=False)

    # Only the brand name goes to the search provider.
    payload = {
        "query": f"{name} official website shop",
        "topic": "general",
        "country": "india",
        "search_depth": "basic",
        "max_results": 10,
        "include_answer": False,
        "include_raw_content": False,
    }
    report("Searching the web for the store’s official site…")
    try:
        with httpx.stream(
            "POST", "https://api.tavily.com/search",
            headers={"Authorization": f"Bearer {key}"},
            json=payload, timeout=8.0, follow_redirects=False,
        ) as response:
            response.raise_for_status()
            raw = bytearray()
            for chunk in response.iter_bytes():
                raw.extend(chunk)
                if len(raw) > MAX_RESPONSE_BYTES:
                    return BrandSearch(available=False)
        body = json.loads(raw)
    except (httpx.HTTPError, ValueError) as error:
        logger.warning("Ask brand search failed: %s", type(error).__name__)
        return BrandSearch(available=False)

    results = body.get("results") if isinstance(body, dict) else None
    if not isinstance(results, list):
        return BrandSearch(available=False)
    candidates = []
    seen_sources = set()
    per_host: dict[str, int] = {}
    for result in results[:10]:
        candidate = candidate_from_result(result)
        if candidate is None or candidate.source_url in seen_sources:
            continue
        host = urlsplit(candidate.source_url).netloc.removeprefix("www.")
        if per_host.get(host, 0) >= 2:
            continue
        candidates.append(candidate)
        seen_sources.add(candidate.source_url)
        per_host[host] = per_host.get(host, 0) + 1
    return BrandSearch(tuple(candidates))
