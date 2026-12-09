from dataclasses import dataclass
import re
from urllib.parse import urlsplit


@dataclass(frozen=True)
class Storefront:
    name: str
    origin: str
    mention: re.Pattern[str]
    audience: str | None = None
    discovery_terms: tuple[str, ...] = ("shirt", "t-shirt", "pants", "hoodie", "jacket", "shorts")
    policies: tuple[tuple[str, str], ...] = ()
    support_email: str | None = None


STOREFRONTS = (
    Storefront(
        "5feet11", "https://www.5feet11.com", re.compile(r"\b5\s*feet\s*11\b", re.I),
        support_email="support@5feet11.com",
        policies=(("Shipping", "/pages/shipping-policy"), ("Returns, exchanges & refunds", "/pages/return-policy")),
    ),
    Storefront(
        "Bonkers Corner", "https://www.bonkerscorner.com", re.compile(r"\bbonkers(?:\s*corner)?\b", re.I),
        support_email="info@bonkerscorner.com",
        policies=(("Shipping", "/policies/shipping-policy"), ("Returns, exchanges & refunds", "/pages/return-exchange-policy")),
    ),
    Storefront(
        "Libas", "https://www.libas.in", re.compile(r"\blibas\b", re.I),
        support_email="care@libas.in",
        audience="women",
        discovery_terms=("kurta", "kurti", "suit", "dupatta", "co-ord", "dress"),
        policies=(
            ("Shipping", "/pages/shipping-policy"), ("Returns & exchanges", "/pages/return-exchange"),
            ("Refunds", "/pages/refund-policy"),
        ),
    ),
    Storefront(
        "House of Chikankari", "https://www.houseofchikankari.in", re.compile(r"\bhouse\s+of\s+chikankari\b", re.I),
        support_email="info@houseofchikankari.in",
        discovery_terms=("kurta", "kurti", "suit", "dupatta", "co-ord", "dress"),
        policies=(("Shipping", "/pages/shipping-delivery-policy"), ("Returns, exchanges & refunds", "/pages/return-exchange-policy")),
    ),
    Storefront(
        "Vastramay", "https://vastramay.com", re.compile(r"\bvastramay\b", re.I),
        discovery_terms=("kurta", "sherwani", "nehru jacket", "kurta set", "ethnic shirt", "dhoti"),
    ),
    Storefront(
        "Freeze Studios", "https://shopfreezestudios.com", re.compile(r"\bfreeze\s+studios?\b", re.I),
        discovery_terms=("tee", "hoodie", "sweater", "shirt", "jacket", "shorts"),
    ),
)


def catalog_for_url(url: str) -> Storefront | None:
    try:
        parsed = urlsplit(url)
        host = parsed.hostname
    except ValueError:
        return None
    if parsed.scheme not in {"http", "https"} or not host or parsed.username is not None or parsed.password is not None:
        return None
    host = host.lower().removeprefix("www.")
    return next(
        (store for store in STOREFRONTS if urlsplit(store.origin).hostname.removeprefix("www.") == host),
        None,
    )
