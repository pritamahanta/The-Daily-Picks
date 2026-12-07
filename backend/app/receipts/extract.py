import re
from collections.abc import Iterable
from datetime import date, datetime

from pydantic import BaseModel, TypeAdapter, ValidationError

from app.purchases.schemas import MinorAmount, StoreText


class ReceiptDraft(BaseModel):
    store_name: str | None
    order_number: str | None
    purchased_on: date | None
    currency: str | None
    total_minor: int | None


order_number_pattern = re.compile(
    r"\border[ \t]*(?:number[ \t]*:[ \t]*|#[ \t]*)([a-z0-9][a-z0-9_-]{0,119})(?![a-z0-9_-])",
    re.IGNORECASE,
)
rupee_amount_pattern = re.compile(
    r"(INR|₹|Rs\.?)?[ \t]*([0-9]+(?:,[0-9]+)*)(?:\.([0-9]{1,2}))?[ \t]*(INR|₹|Rs\.?)?",
    re.IGNORECASE,
)
grouped_digits = re.compile(r"(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]{1,2}(?:,[0-9]{2})+,[0-9]{3})")
amount_adapter = TypeAdapter(MinorAmount)
store_adapter = TypeAdapter(StoreText)


def only_value[T](values: Iterable[T]) -> T | None:
    distinct = set(values)
    return next(iter(distinct)) if len(distinct) == 1 else None


def labelled_values(body: str, labels: str, *, allow_layout_spacing: bool = False) -> list[str]:
    normalized = body.replace("\u00a0", " ").replace("\u202f", " ")
    separator = r"(?:[ \t]*:| {2,}|\t)" if allow_layout_spacing else r"[ \t]*:"
    inline = re.compile(rf"(?:{labels}){separator}(.+)", re.IGNORECASE)
    standalone = re.compile(rf"(?:{labels})[ \t]*:?", re.IGNORECASE)
    lines = [line.strip() for line in normalized.splitlines()]
    values = []
    for index, line in enumerate(lines):
        if match := inline.fullmatch(line):
            values.append(match.group(1).strip())
        elif allow_layout_spacing and standalone.fullmatch(line) and index + 1 < len(lines):
            values.append(lines[index + 1])
    return values


def read_date(value: str) -> date | None:
    value = re.sub(r"\b([0-9]{1,2})(?:st|nd|rd|th)\b", r"\1", value, flags=re.IGNORECASE)
    value = re.sub(r",[ \t]*", " ", value)
    for date_format in ("%Y-%m-%d", "%d %b %Y", "%d %B %Y", "%b %d %Y", "%B %d %Y"):
        try:
            return datetime.strptime(value, date_format).date()
        except ValueError:
            continue
    return None


def read_rupee_total(value: str) -> int | None:
    match = rupee_amount_pattern.fullmatch(value)
    if match is None:
        return None

    prefix, whole, fraction, suffix = match.groups()
    if not (prefix or suffix) or ("," in whole and grouped_digits.fullmatch(whole) is None):
        return None

    digits = whole.replace(",", "").lstrip("0") + (fraction or "").ljust(2, "0")
    if len(digits) > 16:
        return None
    try:
        return amount_adapter.validate_python(int(digits))
    except ValidationError:
        return None


def extract_receipt(subject: str, body: str) -> ReceiptDraft:
    store = only_value(labelled_values(body, r"store(?: name)?|merchant(?: name)?"))
    if store is not None:
        try:
            store = store_adapter.validate_python(store)
        except ValidationError:
            store = None

    total = only_value(
        read_rupee_total(value)
        for value in labelled_values(
            body, r"total paid|amount paid|grand total|order total|total", allow_layout_spacing=True,
        )
    )
    return ReceiptDraft(
        store_name=store,
        order_number=only_value(order_number_pattern.findall(f"{subject}\n{body}")),
        purchased_on=only_value(
            read_date(value)
            for value in labelled_values(
                body, r"order date|purchase date|ordered on|purchased on", allow_layout_spacing=True,
            )
        ),
        currency="INR" if total is not None else None,
        total_minor=total,
    )
