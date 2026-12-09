import html
import json
import re
from urllib.parse import urlencode, urlsplit, urlunsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from pydantic import BaseModel

from app.stores.catalogs import Storefront


SHOPIFY_CDN = "cdn.shopify.com"
PRODUCT_PATH = re.compile(r"/products/[a-z0-9][a-z0-9_-]{0,199}")
DETAIL_LABELS = re.compile(
    r"\b(composition|fabric|material|colou?r|fit|model info|wash care|care instructions|care|notes?)\s*:",
    re.IGNORECASE,
)
LABEL_NAMES = {
    "composition": "Material", "fabric": "Material", "material": "Material",
    "color": "Color", "colour": "Color", "fit": "Fit", "model info": "Model",
    "wash care": "Care", "care instructions": "Care", "care": "Care",
}


class ProductDetails(BaseModel):
    images: list[str]
    summary: str
    facts: dict[str, str]
    care: str


def plain_text(value: str) -> str:
    return " ".join(html.unescape(re.sub(r"<[^>]*>", " ", value)).split())


def product_image_url(raw_url: str, store: Storefront, *, width: int, allow_alias: bool = False) -> str | None:
    try:
        image = urlsplit(raw_url)
    except ValueError:
        return None
    host = urlsplit(store.origin).netloc
    store_hosts = {host, host.removeprefix("www.")} if allow_alias else {host}
    if not image.scheme:
        if image.netloc in store_hosts | {SHOPIFY_CDN}:
            image = image._replace(scheme="https")
        elif not image.netloc and image.path.startswith("/cdn/shop/"):
            image = image._replace(scheme="https", netloc=host)
    store_image = image.netloc in store_hosts and image.path.startswith("/cdn/shop/")
    if image.scheme != "https" or (image.netloc != SHOPIFY_CDN and not store_image):
        return None
    return urlunsplit((image.scheme, image.netloc, image.path, urlencode({"width": width}), ""))


class SameStoreRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        original = urlsplit(req.full_url)
        target = urlsplit(newurl)
        if target.scheme != "https" or target.netloc.removeprefix("www.") != original.netloc.removeprefix("www."):
            raise ValueError("Unexpected product redirect")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def readable_excerpt(text: str, limit: int) -> str:
    if len(text) <= limit:
        return text
    return text[:limit + 1].rsplit(" ", 1)[0][:limit].rstrip(" ,;") + "…"


def parse_product_details(payload: dict, store: Storefront) -> ProductDetails:
    raw_images = payload.get("images")
    images = {}
    if isinstance(raw_images, list):
        for raw in raw_images[:30]:
            image = product_image_url(raw, store, width=1000, allow_alias=True) if isinstance(raw, str) else None
            if image:
                images[image] = None
            if len(images) == 12:
                break
    featured = payload.get("featured_image")
    if not images and isinstance(featured, str):
        image = product_image_url(featured, store, width=1000, allow_alias=True)
        if image:
            images[image] = None

    raw_description = payload.get("description")
    text = plain_text(raw_description) if isinstance(raw_description, str) else ""
    labels = list(DETAIL_LABELS.finditer(text))
    summary = text[:labels[0].start()].strip() if labels else text
    fields = {}
    for index, label in enumerate(labels):
        field = LABEL_NAMES.get(label[1].lower())
        end = labels[index + 1].start() if index + 1 < len(labels) else len(text)
        value = text[label.end():end].strip()
        if field and value:
            fields.setdefault(field, value)

    options = payload.get("options")
    variants = payload.get("variants")
    if isinstance(options, list):
        for option in options:
            if not isinstance(option, dict):
                continue
            name = option.get("name")
            values = option.get("values")
            position = option.get("position")
            if not isinstance(values, list) and position in (1, 2, 3) and isinstance(variants, list):
                values = [variant.get(f"option{position}") for variant in variants[:250] if isinstance(variant, dict)]
            field = {"size": "Sizes", "color": "Color", "colour": "Color"}.get(name.lower()) if isinstance(name, str) else None
            if field and isinstance(values, list):
                choices = [value.strip() for value in values[:250] if isinstance(value, str) and 0 < len(value.strip()) <= 45]
                if choices:
                    fields.setdefault(field, ", ".join(list(dict.fromkeys(choices))[:20]))

    return ProductDetails(
        images=list(images),
        summary=readable_excerpt(summary, 440),
        facts={
            key: readable_excerpt(fields[key], 200)
            for key in ("Material", "Color", "Fit", "Sizes", "Model")
            if key in fields
        },
        care=readable_excerpt(fields.get("Care", ""), 500),
    )


def fetch_product_details(store: Storefront, path: str) -> ProductDetails:
    request = Request(f"{store.origin}{path}.js", headers={"Accept": "application/json"})
    opener = build_opener(SameStoreRedirect())
    with opener.open(request, timeout=6) as response:
        raw = response.read(1_000_001)
    if len(raw) > 1_000_000:
        raise ValueError("Product response too large")
    product = json.loads(raw)
    if not isinstance(product, dict) or product.get("handle") != path.rsplit("/", 1)[-1]:
        raise ValueError("Unexpected product response")
    return parse_product_details(product, store)
