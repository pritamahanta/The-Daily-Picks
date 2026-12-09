from dataclasses import dataclass
import re
from typing import Annotated
from urllib.parse import urlsplit
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationError

from app.assistant.store_actions import HM_ALIAS, WEBSITE
from app.stores.routes import SavedStoreResponse, saved_stores_for_user


class StoreRemovalArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    store_names: Annotated[
        list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]],
        Field(min_length=1, max_length=20),
    ]


class StoreRemovalItem(BaseModel):
    id: UUID
    name: str


@dataclass(frozen=True)
class StoreRemovalResult:
    answer: str
    stores: list[StoreRemovalItem] | None = None


PREPARE_STORE_REMOVAL_TOOL = {
    "type": "function",
    "name": "prepare_store_removal",
    "description": (
        "Look up every store the user explicitly wants to remove from My Stores and prepare one confirmation. "
        "Pass every store name or website in their latest message. This tool does not remove anything."
    ),
    "parameters": StoreRemovalArgs.model_json_schema(),
    "strict": True,
}

REMOVE_PREFIX = re.compile(
    r"^(?:(?:can|could|would|will) you\s+|i (?:want|would like) to\s+)?(?:please\s+)?(?:remove|delete|unsave|drop)\s+",
    re.I,
)
STORE_SOURCE = re.compile(r"\s+(?:from|off)\s+(?:(?:my|the|saved|favorite|preferred)\s+)*(?:stores?|brands?)\b", re.I)
OTHER_SOURCE = re.compile(r"\s+(?:from|off|in|on|to)\s+", re.I)
REGION_SUFFIX = re.compile(r"\s+india$", re.I)
SMALL_WORDS = re.compile(r"\w+", re.UNICODE)
CLARIFY = "Which stores should I remove? Give me the names as shown in My Stores."


def removal_target(question: str) -> str:
    question = question.strip()
    command = REMOVE_PREFIX.match(question)
    if command is None:
        return ""
    target = question[command.end():]
    if source := STORE_SOURCE.search(target):
        return target[:source.start()].strip()
    return "" if OTHER_SOURCE.search(target) else target.strip()


def is_store_remove_request(question: str) -> bool:
    return bool(removal_target(question))


def store_host(value: str) -> str:
    try:
        host = urlsplit(value if "://" in value else "https://" + value).hostname or ""
    except ValueError:
        return ""
    return re.sub(r"^www\d*\.", "", host, flags=re.I)


def name_key(name: str) -> str:
    return "".join(SMALL_WORDS.findall(REGION_SUFFIX.sub("", name).casefold()))


def mentioned(name: str, target: str) -> bool:
    if HM_ALIAS.fullmatch(name) and HM_ALIAS.search(target):
        return True
    words = SMALL_WORDS.findall(REGION_SUFFIX.sub("", name))
    pattern = r"[\W_]*".join(re.escape(word) for word in words)
    return bool(pattern and re.search(rf"(?<!\w){pattern}(?!\w)", target, re.I))


def matching_stores(name: str, stores: list[SavedStoreResponse]) -> list[SavedStoreResponse]:
    key = name_key(name)
    website_host = store_host(name) if WEBSITE.fullmatch(name) else ""
    if website_host:
        by_host = [store for store in stores if store_host(store.website_url) == website_host]
        path = urlsplit(name if "://" in name else "https://" + name).path.rstrip("/")
        if path:
            return [store for store in by_host if urlsplit(store.website_url).path.rstrip("/") == path]
        return by_host
    if HM_ALIAS.fullmatch(name):
        return [
            store for store in stores
            if HM_ALIAS.fullmatch(store.name) or store_host(store.website_url) == "hm.com"
        ]
    return [
        store for store in stores
        if key and (
            key == name_key(store.name)
            or (store.catalog_name and key == name_key(store.catalog_name))
            or key == name_key(store_host(store.website_url).split(".")[0])
        )
    ]


def prepare_store_removal(user_id: UUID, question: str, arguments: str) -> StoreRemovalResult:
    target = removal_target(question)
    if not target:
        return StoreRemovalResult(CLARIFY)
    try:
        names = StoreRemovalArgs.model_validate_json(arguments).store_names
    except ValidationError:
        return StoreRemovalResult(CLARIFY)
    if any(not mentioned(name, target) for name in names):
        return StoreRemovalResult(CLARIFY)

    saved = saved_stores_for_user(user_id)
    selected = {}
    for name in names:
        matches = matching_stores(name, saved)
        if not matches:
            return StoreRemovalResult(f"I couldn’t find {name} in My Stores. Check the saved name.")
        if len(matches) > 1:
            return StoreRemovalResult(
                f"More than one saved store matches {name}. Give me the exact website address."
            )
        store = matches[0]
        selected[store.id] = StoreRemovalItem(id=store.id, name=store.name)

    message = "Remove this store from My Stores?" if len(selected) == 1 else f"Remove these {len(selected)} stores from My Stores?"
    return StoreRemovalResult(message, list(selected.values()))
