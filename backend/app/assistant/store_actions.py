from dataclasses import asdict, dataclass
import re
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationError

from app.assistant.brand_search import BrandCandidate, search_brand
from app.assistant.progress import ReportProgress, ignore_progress
from app.stores.catalogs import STOREFRONTS
from app.stores.routes import SaveStoreRequest


class StoreNameArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    store_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


class StoreMatchArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    candidate_id: Annotated[int, Field(strict=True, ge=0, le=10)]


@dataclass(frozen=True)
class StoreActionResult:
    answer: str
    store_proposal: SaveStoreRequest | None = None


@dataclass(frozen=True)
class StoreLookup:
    name: str
    candidates: tuple[BrandCandidate, ...]

    def tool_output(self) -> dict:
        return {
            "requested_brand": self.name,
            "candidates": [
                {"candidate_id": index, **asdict(candidate)}
                for index, candidate in enumerate(self.candidates, start=1)
            ],
        }


FIND_STORE_TOOL = {
    "type": "function",
    "name": "find_store",
    "description": "Look up one brand or retailer the user explicitly asks to add to My Stores. Use the brand name as written by the user.",
    "parameters": StoreNameArgs.model_json_schema(),
    "strict": True,
}
SELECT_STORE_TOOL = {
    "type": "function",
    "name": "select_store_website",
    "description": (
        "Select an official storefront using its returned candidate_id. Compare the title, domain, and search snippet. "
        "Use zero if the brand identity or official website is unclear, or multiple brands could match."
    ),
    "parameters": StoreMatchArgs.model_json_schema(),
    "strict": True,
}

ADD_REQUEST = re.compile(
    r"^(?:(?:can|could|would|will) you\s+)?(?:please\s+)?(?:add|save)\s+(?=\S)", re.I,
)
STORE_DESTINATION = re.compile(
    r"\b(?:to|in|into|under|as)\s+(?:(?:my|the|a|saved|preferred|favorite)\s+)*(?:stores?|brands?)\b", re.I,
)
STORE_NAME_PREFIX = re.compile(r"^(?:(?:a|the|this)\s+)?(?:store|brand)\s+", re.I)
BARE_NAME = re.compile(r"[\w&'’.+\-]+(?:\s+[\w&'’.+\-]+){0,7}")
HM_ALIAS = re.compile(r"\b(?:h\s*(?:&|and|n)\s*m|hm)(?:\s+india)?\b", re.I)
WEBSITE = re.compile(
    r"(?<![\w@/:.-])(?:https?://)?(?:[a-z0-9-]+\.)+[a-z]{2,}"
    r"(?::\d{1,5})?(?:[/?#][^\s<>\"']*)?(?![\w-])", re.I,
)
NO_MATCH = "I couldn’t identify one official site. Try again with the full brand name or include its website."


def is_store_add_request(question: str) -> bool:
    question = question.strip()
    command = ADD_REQUEST.match(question)
    if command is None:
        return False
    target = question[command.end():]
    if re.search(r"\b(?:to|in|into|on)\s+(?:my\s+)?(?:explore|the feed)\b", target, re.I):
        return False
    bare_target = re.sub(r"\s+please$", "", target.rstrip(" .?!"), flags=re.I)
    return bool(
        STORE_DESTINATION.search(target)
        or STORE_NAME_PREFIX.match(target)
        or BARE_NAME.fullmatch(bare_target)
    )


def store_proposal(name: str, website: str) -> StoreActionResult:
    try:
        payload = SaveStoreRequest(name=name, website_url=website)
    except ValidationError:
        return StoreActionResult("Share a valid website address for that store.")
    return StoreActionResult(f"Add {payload.name} to My Stores?", store_proposal=payload)


def find_store(
    question: str, arguments: str, *, report: ReportProgress = ignore_progress,
) -> StoreActionResult | StoreLookup:
    if not is_store_add_request(question):
        return StoreActionResult("Ask me to add the brand to My Stores to save it.")
    try:
        name = StoreNameArgs.model_validate_json(arguments).store_name
    except ValidationError:
        return StoreActionResult("Which brand or store would you like to add?")

    hm = HM_ALIAS.fullmatch(name) and HM_ALIAS.search(question)
    catalog = next((
        store for store in STOREFRONTS
        if store.mention.fullmatch(name) and store.mention.search(question)
    ), None)
    if not (hm or catalog or re.search(rf"(?<!\w){re.escape(name)}(?!\w)", question, re.I)):
        return StoreActionResult("Which brand or store would you like to add?")

    websites = {match.rstrip(".,!?;:)]}") for match in WEBSITE.findall(question)}
    if len(websites) > 1:
        return StoreActionResult("Send one store name and website at a time.")
    if websites:
        website = websites.pop()
        if not website.lower().startswith(("http://", "https://")):
            website = "https://" + website
        return store_proposal(name, website)
    if hm:
        return store_proposal("H&M India", "https://www2.hm.com/en_in/index.html")
    if catalog:
        return store_proposal(catalog.name, catalog.origin)

    result = search_brand(name, report=report)
    if not result.available:
        return StoreActionResult("Brand lookup is unavailable right now. Try again or share the website.")
    if not result.candidates:
        return StoreActionResult(NO_MATCH)
    return StoreLookup(name, result.candidates)


def select_store(lookup: StoreLookup | None, arguments: str) -> StoreActionResult:
    try:
        candidate_id = StoreMatchArgs.model_validate_json(arguments).candidate_id
    except ValidationError:
        return StoreActionResult(NO_MATCH)
    if lookup is None or not 1 <= candidate_id <= len(lookup.candidates):
        return StoreActionResult(NO_MATCH)
    candidate = lookup.candidates[candidate_id - 1]
    return store_proposal(lookup.name, candidate.storefront_url)
