from dataclasses import dataclass
import re
from typing import Annotated
from uuid import UUID

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, StringConstraints, ValidationError

from app.stores.catalogs import STOREFRONTS
from app.stores.routes import SaveStoreRequest, save_store_for_user


class AddStoreArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    store_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


@dataclass(frozen=True)
class StoreActionResult:
    answer: str
    show_stores: bool = False


ADD_STORE_TOOL = {
    "type": "function",
    "name": "add_store",
    "description": (
        "Save one store or brand to the signed-in user's My Stores list. "
        "Use the brand name explicitly supplied in the latest request. "
        "Known brand aliases such as hnm for H&M are accepted. "
        "For an unfamiliar brand, the user needs to include its website."
    ),
    "parameters": AddStoreArgs.model_json_schema(),
    "strict": True,
}

ADD_REQUEST = re.compile(
    r"^(?:(?:can|could|would|will) you\s+)?(?:please\s+)?(?:add|save)\s+(?=\S)",
    re.I,
)
STORE_DESTINATION = re.compile(
    r"\b(?:to|in|into|under|as)\s+(?:(?:my|the|a|saved|preferred|favorite)\s+)*(?:stores?|brands?)\b",
    re.I,
)
STORE_NAME_PREFIX = re.compile(r"^(?:(?:a|the|this)\s+)?(?:store|brand)\s+", re.I)
HM_ALIAS = re.compile(r"\b(?:h\s*(?:&|and|n)\s*m|hm)(?:\s+india)?\b", re.I)
WEBSITE = re.compile(
    r"(?<![\w@/:.-])(?:https?://)?(?:[a-z0-9-]+\.)+[a-z]{2,}"
    r"(?::\d{1,5})?(?:[/?#][^\s<>\"']*)?(?![\w-])",
    re.I,
)
REPEAT_WITH_WEBSITE = 'Include the store name and website in one message, like “Add Example Store to My Stores: https://example.com”.'


def is_store_add_request(question: str) -> bool:
    question = question.strip()
    command = ADD_REQUEST.match(question)
    if command is None:
        return False
    target = question[command.end():]
    return bool(STORE_DESTINATION.search(target) or STORE_NAME_PREFIX.match(target))


def add_store_from_question(user_id: UUID, question: str, arguments: str) -> StoreActionResult:
    if not is_store_add_request(question):
        return StoreActionResult("Ask me to add the brand to My Stores to save it.")

    try:
        name = AddStoreArgs.model_validate_json(arguments).store_name
    except ValidationError:
        return StoreActionResult(REPEAT_WITH_WEBSITE)

    websites = {match.rstrip(".,!?;:)]}") for match in WEBSITE.findall(question)}
    if len(websites) > 1:
        return StoreActionResult("Send one store name and website at a time.")
    website = next(iter(websites), "")
    if website and not website.lower().startswith(("http://", "https://")):
        website = "https://" + website

    if HM_ALIAS.fullmatch(name) and HM_ALIAS.search(question):
        name = "H&M India"
        website = website or "https://www2.hm.com/en_in/index.html"
    else:
        catalog = next((
            store for store in STOREFRONTS
            if store.mention.fullmatch(name) and store.mention.search(question)
        ), None)
        if catalog:
            name = catalog.name
            website = website or catalog.origin
        elif not website or not re.search(rf"(?<!\w){re.escape(name)}(?!\w)", question, re.I):
            return StoreActionResult(REPEAT_WITH_WEBSITE)

    try:
        payload = SaveStoreRequest(name=name, website_url=website)
        saved = save_store_for_user(user_id, payload)
    except ValidationError:
        return StoreActionResult(REPEAT_WITH_WEBSITE)
    except HTTPException as error:
        if error.status_code != 409:
            raise
        return StoreActionResult(f"{name} is already in My Stores.", show_stores=True)

    answer = f"Added {saved.name} to My Stores."
    if saved.catalog_name is None:
        answer += " Explore doesn’t search this store yet."
    return StoreActionResult(answer, show_stores=True)
