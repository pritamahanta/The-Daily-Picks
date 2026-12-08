import logging

from openai import APIError, OpenAI
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.assistant.provider import load_assistant_provider

logger = logging.getLogger(__name__)

TOOL_NAME = "search_store_catalogs"
FIT_OPTIONS = ("boxy", "oversized", "cropped", "relaxed", "slim")
INSTRUCTIONS = (
    "You interpret shopping requests for an Indian clothing search. Call search_store_catalogs "
    "once for each clothing request. Use the garment name and explicitly requested color, print, "
    "or material as concise product-title keywords. Keep fit preferences separate. Drop retailer "
    "names, filler, and explanations of why the user wants the item. For an outfit, search for "
    "one relevant garment. Set a budget only when the user specifies a numeric maximum, and "
    "never turn a clothing size into a budget. Use 0 when there is no budget. Set exclusive "
    "only for an explicitly strict upper limit such as under or less than. The live store "
    "results supply all product facts. Do not invent listings or answer conversationally."
)

SEARCH_TOOL = {
    "type": "function",
    "function": {
        "name": TOOL_NAME,
        "description": "Search the app's connected live clothing catalogs.",
        "parameters": {
            "type": "object",
            "properties": {
                "keywords": {"type": "string", "description": "A short phrase of product-title keywords."},
                "fit": {"type": "array", "items": {"type": "string", "enum": list(FIT_OPTIONS)}},
                "max_price_inr": {"type": "integer", "description": "Maximum whole rupees, or 0 if unspecified."},
                "exclusive": {"type": "boolean"},
            },
            "required": ["keywords", "fit", "max_price_inr", "exclusive"],
            "additionalProperties": False,
        },
    },
}


class SearchToolCall(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)

    keywords: str = Field(min_length=1, max_length=90)
    fit: list[str] = Field(max_length=5)
    max_price_inr: int = Field(ge=0, le=1_000_000)
    exclusive: bool


def request_search_tool(query: str) -> SearchToolCall | None:
    provider = load_assistant_provider()
    if not provider or not provider.api_key:
        return None

    if provider.name == "Gemini":
        options = {"max_tokens": 600}
    else:
        options = {"max_completion_tokens": 600, "parallel_tool_calls": False}
        if provider.name == "Groq" and provider.model.startswith("openai/gpt-oss"):
            options["reasoning_effort"] = "low"

    try:
        with OpenAI(api_key=provider.api_key, base_url=provider.base_url, timeout=8.0, max_retries=0) as client:
            completion = client.chat.completions.create(
                model=provider.model,
                messages=[
                    {"role": "system", "content": INSTRUCTIONS},
                    {"role": "user", "content": query},
                ],
                tools=[SEARCH_TOOL],
                tool_choice="auto",
                **options,
            )
        if not completion.choices or completion.choices[0].finish_reason == "length":
            return None
        calls = completion.choices[0].message.tool_calls or []
        if len(calls) != 1:
            return None
        call = calls[0]
        if call.type != "function" or call.function.name != TOOL_NAME:
            return None
        plan = SearchToolCall.model_validate_json(call.function.arguments)
        return plan if set(plan.fit) <= set(FIT_OPTIONS) else None
    except (APIError, ValidationError) as error:
        logger.info("Explore used keyword search after %s AI error: %s", provider.name, type(error).__name__)
        return None
