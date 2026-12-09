import html
import json
import re
from html.parser import HTMLParser
from urllib.parse import urlencode, urlsplit, urlunsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from pydantic import BaseModel, Field

from app.stores.catalogs import Storefront


SHOPIFY_CDN = "cdn.shopify.com"
PRODUCT_PATH = re.compile(r"/products/[a-z0-9][a-z0-9_-]{0,199}")
DETAIL_LABELS = re.compile(
    r"\b(composition|fabric|material|colou?r|fit|model info|wash care|care instructions|care|notes?"
    r"|generic name|net qty|date of manufacture)\s*(?::|\s[-–—]\s)",
    re.IGNORECASE,
)
LABEL_NAMES = {
    "composition": "Material", "fabric": "Material", "material": "Material",
    "color": "Color", "colour": "Color", "fit": "Fit", "model info": "Model",
    "wash care": "Care", "care instructions": "Care", "care": "Care",
    "generic name": "Type", "net qty": "Quantity", "date of manufacture": "Manufactured",
}
COUPON = re.compile(
    r"\b(?i:use\s+(?:coupon\s+)?code|(?:coupon|discount|promo)\s+code)\s*:?\s*([A-Z][A-Z0-9_-]{2,24})\b"
)
OPTION_NAMES = {"color": "Color", "colour": "Color", "size": "Size", "gender": "Gender", "audience": "Gender"}
OPTION_ORDER = {"Gender": 0, "Color": 1, "Size": 2}


class ProductVariant(BaseModel):
    id: str | None = None
    options: dict[str, str]
    available: bool
    quantity: int | None = None
    discount: int | None = None
    photo_group: str | None = None
    image: str | None = None
    price: float | None = None


class LinkedColor(BaseModel):
    label: str
    url: str


class ProductDetails(BaseModel):
    images: list[str]
    summary: str
    facts: dict[str, str]
    care: str
    option_names: list[str] = Field(default_factory=list)
    variants: list[ProductVariant] = Field(default_factory=list)
    coupons: list[str] = Field(default_factory=list)
    photo_groups: dict[str, list[str]] = Field(default_factory=dict)
    linked_colors: list[LinkedColor] = Field(default_factory=list)
    name: str = ""
    pre_order: bool = False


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
    return urlunsplit((image.scheme, host if store_image else image.netloc, image.path, urlencode({"width": width}), ""))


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


def audience(value: str) -> str | None:
    text = value.casefold()
    women = re.search(r"\b(?:women|woman|female|ladies)\b", text)
    men = re.search(r"\b(?:men|man|male)\b", text)
    if women and not men:
        return "Women"
    if men and not women:
        return "Men"
    return None


def variant_options(payload: dict) -> list[tuple[str, int]]:
    options = payload.get("options")
    if not isinstance(options, list):
        return []
    names = {}
    for index, option in enumerate(options[:3], start=1):
        name = option.get("name") if isinstance(option, dict) else option
        position = option.get("position", index) if isinstance(option, dict) else index
        if isinstance(name, str) and name.strip().casefold() != "title" and type(position) is int and position in (1, 2, 3):
            name = name.strip()[:45]
            if name:
                names.setdefault(OPTION_NAMES.get(name.casefold(), name), position)
    return sorted(names.items(), key=lambda option: OPTION_ORDER.get(option[0], 3))


def parse_variants(payload: dict, store: Storefront, images: dict[str, set[str]]) -> tuple[list[str], list[ProductVariant]]:
    names = variant_options(payload)
    raw_variants = payload.get("variants")
    if not isinstance(raw_variants, list):
        return [], []
    variants = []
    for raw in raw_variants[:250]:
        if not isinstance(raw, dict) or type(raw.get("available")) is not bool:
            continue
        values = {}
        for name, position in names:
            value = raw.get(f"option{position}")
            if isinstance(value, str) and value.strip():
                values[name] = value.strip()[:60]
        if len(values) != len(names):
            continue
        quantity = raw.get("inventory_quantity")
        price, compare = raw.get("price"), raw.get("compare_at_price")
        identifier = raw.get("id")
        group = audience(values.get("Gender", ""))
        discount = None
        if type(price) is int and type(compare) is int and 0 < price < compare:
            discount = (compare - price) * 100 // compare or None
        featured = raw.get("featured_image")
        src = featured.get("src") if isinstance(featured, dict) else featured
        image = product_image_url(src, store, width=1000, allow_alias=True) if isinstance(src, str) else None
        if image:
            if image in images or len(images) < 30:
                images.setdefault(image, set())
                if group:
                    images[image].add(group)
        variants.append(ProductVariant(
            id=str(identifier) if type(identifier) is int and identifier > 0 else None,
            options=values,
            available=raw["available"],
            quantity=quantity if raw["available"] and type(quantity) is int and quantity > 0 else None,
            discount=discount,
            photo_group=group,
            image=image,
            price=price / 100 if type(price) is int and 0 < price < 1_000_000_000 else None,
        ))
    return [name for name, _ in names] if variants else [], variants


def parse_product_details(payload: dict, store: Storefront) -> ProductDetails:
    raw_images = payload.get("images")
    images = {}
    if isinstance(raw_images, list):
        for raw in raw_images[:30]:
            image = product_image_url(raw, store, width=1000, allow_alias=True) if isinstance(raw, str) else None
            if image:
                images.setdefault(image, set())
            if len(images) == 12:
                break
    featured = payload.get("featured_image")
    if not images and isinstance(featured, str):
        image = product_image_url(featured, store, width=1000, allow_alias=True)
        if image:
            images[image] = set()

    media = payload.get("media")
    if isinstance(media, list):
        for item in media[:30]:
            if not isinstance(item, dict) or item.get("media_type") not in (None, "image"):
                continue
            preview = item.get("preview_image")
            source = preview.get("src") if isinstance(preview, dict) else item.get("src")
            alt = item.get("alt") or (preview.get("alt") if isinstance(preview, dict) else None)
            if isinstance(source, str) and isinstance(alt, str):
                url = product_image_url(source, store, width=1000, allow_alias=True)
                model_labels = re.findall(
                    r"\b(?:male|female|men|women|man|woman)\s+(?:model|wearing)\b", alt, re.IGNORECASE
                )
                group = audience(" ".join(model_labels))
                if url in images and group:
                    images[url].add(group)

    option_names, variants = parse_variants(payload, store, images)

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
    raw_variants = payload.get("variants")
    if isinstance(options, list):
        for option in options:
            if not isinstance(option, dict):
                continue
            name = option.get("name")
            values = option.get("values")
            position = option.get("position")
            if not isinstance(values, list) and position in (1, 2, 3) and isinstance(raw_variants, list):
                values = [variant.get(f"option{position}") for variant in raw_variants[:250] if isinstance(variant, dict)]
            field = {"size": "Sizes", "color": "Color", "colour": "Color"}.get(name.lower()) if isinstance(name, str) else None
            if field and isinstance(values, list):
                choices = [value.strip() for value in values[:250] if isinstance(value, str) and 0 < len(value.strip()) <= 45]
                if choices:
                    fields.setdefault(field, ", ".join(list(dict.fromkeys(choices))[:20]))

    title = payload.get("title")
    tags = payload.get("tags")
    name = title.strip()[:180] if isinstance(title, str) else ""
    pre_order = bool(re.search(r"\bpre[ -]?order\b", name, re.IGNORECASE)) or (
        isinstance(tags, list)
        and any(isinstance(tag, str) and tag.strip().casefold().replace("-", "").replace(" ", "") == "preorder" for tag in tags)
    )
    return ProductDetails(
        images=list(images),
        name=name,
        pre_order=pre_order,
        summary=readable_excerpt(summary, 440),
        facts={
            key: readable_excerpt(fields[key], 200)
            for key in ("Material", "Color", "Fit", "Sizes", "Model", "Type", "Quantity", "Manufactured")
            if key in fields and not (key == "Sizes" and "Size" in option_names) and not (key == "Color" and "Color" in option_names)
        },
        care=readable_excerpt(fields.get("Care", ""), 500),
        option_names=option_names,
        variants=variants,
        coupons=list(dict.fromkeys(
            code for code in COUPON.findall(text) if code not in {"BELOW", "HERE", "YOUR", "THE", "FOR", "AT"}
        ))[:5],
        photo_groups={
            group: urls
            for group in ("Men", "Women")
            if (urls := [url for url, groups in images.items() if groups == {group}])
        },
    )


class ColorLinks(HTMLParser):
    """Read the consecutive product links under the retailer's All Colours heading."""

    def __init__(self, store: Storefront):
        super().__init__()
        self.store = store
        self.heading = ""
        self.label = []
        self.href = None
        self.reading = False
        self.finished = False
        self.links: dict[str, LinkedColor] = {}

    def handle_starttag(self, tag, attrs):
        if self.finished:
            return
        attributes = dict(attrs)
        if re.fullmatch(r"h[1-6]", tag):
            if self.reading:
                self.finished = True
            self.heading = tag
            self.label = []
        elif self.reading and tag == "a":
            self.href = attributes.get("href") or ""
            self.label = [attributes.get("aria-label") or attributes.get("title") or ""]
        elif self.href is not None and tag == "img" and not any(self.label):
            self.label.append(attributes.get("alt") or "")
        elif self.reading and self.links and tag in {"input", "select", "summary"}:
            self.finished = True

    def handle_data(self, data):
        if self.heading or self.href is not None:
            self.label.append(data)
        elif self.reading and self.links and data.strip().strip("×✕+ "):
            self.finished = True

    def handle_endtag(self, tag):
        if tag == self.heading:
            if not self.finished:
                self.reading = " ".join("".join(self.label).split()).casefold() in {"all colours", "all colors"}
            self.heading = ""
        elif tag == "a" and self.href is not None:
            href, self.href = self.href, None
            if self.finished:
                return
            try:
                target = urlsplit(href)
            except ValueError:
                return
            host = urlsplit(self.store.origin).netloc
            if (target.scheme, target.netloc) not in {("", ""), ("https", host)}:
                return
            path = re.sub(r"^/collections/[a-z0-9_-]+(?=/products/)", "", target.path).rstrip("/")
            if not PRODUCT_PATH.fullmatch(path):
                return
            label = " ".join(" ".join(dict.fromkeys(self.label)).split())[:85]
            if label:
                self.links.setdefault(path, LinkedColor(label=label, url=self.store.origin + path))
            if len(self.links) >= 30:
                self.finished = True


def fetch_linked_colors(opener, store: Storefront, path: str) -> list[LinkedColor]:
    request = Request(store.origin + path, headers={"Accept": "text/html"})
    try:
        with opener.open(request, timeout=2.5) as response:
            document = response.read(2_000_000).decode("utf-8", errors="replace")
        parser = ColorLinks(store)
        parser.feed(document)
    except (OSError, ValueError):
        return []
    return list(parser.links.values()) if path in parser.links and len(parser.links) > 1 else []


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
    details = parse_product_details(product, store)
    if store.name == "5feet11" and "Color" not in details.option_names:
        details.linked_colors = fetch_linked_colors(opener, store, path)
    return details
