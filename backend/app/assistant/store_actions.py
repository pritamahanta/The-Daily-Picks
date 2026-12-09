from dataclasses import asdict, dataclass
import re
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationError

from app.assistant.brand_search import BrandCandidate, search_brand
from app.assistant.progress import ReportProgress, ignore_progress
from app.stores.catalogs import STOREFRONTS, catalog_for_url
from app.stores.routes import SaveStoreRequest


class StoreNameArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    store_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


class StoreMatchArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    candidate_id: Annotated[int, Field(strict=True, ge=1, le=10)]


@dataclass(frozen=True)
class StoreActionResult:
    answer: str
    store_proposal: SaveStoreRequest | None = None


@dataclass(frozen=True)
class StoreLookup:
    name: str
    candidates: tuple[BrandCandidate, ...]
    web_search_available: bool

    def tool_output(self) -> dict:
        return {
            "requested_brand": self.name,
            "known_brands_for_clarification": [store.name for store in STOREFRONTS] + ["H&M India"],
            "web_search_available": self.web_search_available,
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
        "Propose adding an official storefront only if it clearly matches the exact brand the user requested. "
        "Use a returned candidate_id. For similar brand names or ambiguous results, ask the user which brand they meant."
    ),
    "parameters": StoreMatchArgs.model_json_schema(),
    "strict": True,
}

HM_ALIAS = re.compile(r"\b(?:h\s*(?:&|and|n)\s*m|hm)(?:\s+india)?\b", re.I)
WEBSITE = re.compile(
    r"(?<![\w@/:.-])(?:https?://)?(?:[a-z0-9-]+\.)+[a-z]{2,}"
    r"(?::\d{1,5})?(?:[/?#][^\s<>\"']*)?(?![\w-])", re.I,
)
NO_MATCH = "I couldn’t identify one official site. Try again with the full brand name or include its website."


def store_proposal(name: str, website: str) -> StoreActionResult:
    try:
        payload = SaveStoreRequest(name=name, website_url=website)
    except ValidationError:
        return StoreActionResult("Share a valid website address for that store.")
    return StoreActionResult(f"Add {payload.name} to My Stores?", store_proposal=payload)


def find_store(
    question: str, arguments: str, *, report: ReportProgress = ignore_progress,
) -> StoreActionResult | StoreLookup:
    try:
        name = StoreNameArgs.model_validate_json(arguments).store_name
    except ValidationError:
        return StoreActionResult("Which brand or store would you like to add?")

    websites = {match.rstrip(".,!?;:)]}") for match in WEBSITE.findall(question)}
    if len(websites) > 1:
        return StoreActionResult("Send one store name and website at a time.")
    if websites:
        website = websites.pop()
        if not website.lower().startswith(("http://", "https://")):
            website = "https://" + website
        return store_proposal(name, website)
    if HM_ALIAS.fullmatch(name):
        return store_proposal("H&M India", "https://www2.hm.com/en_in/index.html")
    catalog = next((store for store in STOREFRONTS if store.mention.fullmatch(name)), None)
    if catalog:
        return store_proposal(catalog.name, catalog.origin)

    result = search_brand(name, report=report)
    # Known stores with other names can be offered for clarification. They
    # become selectable when the user picks one and we resolve that name.
    candidates = tuple(
        candidate for candidate in result.candidates
        if catalog_for_url(candidate.storefront_url) is None
    )
    return StoreLookup(name, candidates, web_search_available=result.available)


def select_store(lookup: StoreLookup | None, arguments: str) -> StoreActionResult:
    try:
        candidate_id = StoreMatchArgs.model_validate_json(arguments).candidate_id
    except ValidationError:
        return StoreActionResult(NO_MATCH)
    if lookup is None or not 1 <= candidate_id <= len(lookup.candidates):
        return StoreActionResult(NO_MATCH)
    candidate = lookup.candidates[candidate_id - 1]
    return store_proposal(lookup.name, candidate.storefront_url)
