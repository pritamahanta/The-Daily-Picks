from functools import partial
import logging
import re
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from openai import APIError, APIStatusError, APITimeoutError, OpenAI
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.assistant.agent import AssistantRunError, OrderAnswer, answer_order_question
from app.assistant.chat_agent import answer_chat_question
from app.assistant.imported_orders import ImportedOrderLookup, answer_imported_order_question, lookup_imported_order
from app.assistant.progress import STREAM_TYPE, ReportProgress, ignore_progress, stream_ask
from app.assistant.provider import load_assistant_provider
from app.assistant.store_actions import is_store_add_request
from app.assistant.store_removal import is_store_remove_request
from app.current_user import CurrentUser, get_current_user


router = APIRouter(prefix="/api/assistant", tags=["assistant"])
logger = logging.getLogger(__name__)


def provider_error_message(provider: str, status_code: int, code: str) -> str:
    if code == "credit_balance_exhausted":
        return f"The {provider} API credit balance is exhausted. Check API billing to restore access."
    if code in {
        "insufficient_quota",
        "organization_usage_limit_exceeded",
        "organization_spend_limit_exceeded",
        "project_spend_limit_exceeded",
        "api_key_spend_limit_exceeded",
    }:
        return f"The {provider} API quota or spend limit was reached. Check billing and usage limits."
    if status_code == 401:
        return f"{provider} rejected the API credentials. Check the server's API key."
    if code == "model_not_found" or (provider == "Gemini" and status_code == 404):
        return f"The {provider} project cannot access the configured model. Check its model access."
    if status_code == 403:
        return f"{provider} denied the request. Check the API key and project permissions."
    if provider == "Gemini" and status_code == 429:
        return "Gemini's API quota was reached. Check your project's rate and daily limits in AI Studio."
    if status_code == 429:
        return f"{provider} is rate-limiting the order assistant. Wait briefly and try again."
    return "The order assistant could not finish this lookup. Check the backend log."


QuestionText = Annotated[str, StringConstraints(
    strip_whitespace=True, min_length=1, max_length=1000
)]
AnswerText = Annotated[str, StringConstraints(
    strip_whitespace=True, min_length=1, max_length=6000
)]


class OrderExchange(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: QuestionText
    answer: AnswerText


class OrderQuestion(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: QuestionText
    previous_turns: list[OrderExchange] = Field(default_factory=list, max_length=4)


@router.post("/lookup-imported-order", response_model_exclude_none=True)
def lookup_imported(
    payload: ImportedOrderLookup,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    response: Response,
) -> OrderAnswer:
    answer = lookup_imported_order(current_user.id, payload)
    response.headers["Cache-Control"] = "no-store"
    return answer


@router.post("/ask", response_model=OrderAnswer, response_model_exclude_none=True)
def ask_assistant(
    payload: OrderQuestion,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    request: Request,
    response: Response,
) -> OrderAnswer | Response:
    if STREAM_TYPE in request.headers.get("accept", ""):
        return stream_ask(lambda report: run_ask(payload, current_user.id, report))
    response.headers["Cache-Control"] = "no-store"
    return run_ask(payload, current_user.id)


def run_ask(payload: OrderQuestion, user_id: UUID, report: ReportProgress = ignore_progress) -> OrderAnswer:
    report("Reading your request…")
    store_add = is_store_add_request(payload.question)
    if not (store_add or is_store_remove_request(payload.question)):
        local_answer = answer_imported_order_question(user_id, payload.question)
        if local_answer is not None:
            return local_answer

    configuration = load_assistant_provider()
    if configuration is None:
        logger.warning("Order assistant has an invalid ASSISTANT_PROVIDER setting")
        raise HTTPException(status_code=503, detail="The order assistant provider is not configured.")

    if not configuration.api_key:
        logger.warning("Order assistant is missing %s", configuration.key_name)
        raise HTTPException(status_code=503, detail=f"The order assistant needs {configuration.key_name}.")

    provider = configuration.name
    run_agent = answer_order_question if provider == "OpenAI" else partial(answer_chat_question, provider=provider)
    try:
        with OpenAI(
            api_key=configuration.api_key,
            base_url=configuration.base_url,
            timeout=12.0,
            max_retries=0,
        ) as client:
            answer = run_agent(
                client,
                configuration.model,
                user_id,
                payload.question,
                previous_turns=[turn.model_dump() for turn in payload.previous_turns],
                report=report,
            )
    except APIStatusError as error:
        code = error.code if isinstance(error.code, str) else ""
        safe_code = code if re.fullmatch(r"[a-z][a-z0-9_]{0,63}", code) else "unknown"
        logger.warning(
            "Order assistant provider error provider=%s status=%s code=%s",
            provider, error.status_code, safe_code,
        )
        raise HTTPException(
            status_code=502, detail=provider_error_message(provider, error.status_code, safe_code)
        ) from None
    except APITimeoutError:
        logger.warning("Order assistant provider timeout")
        raise HTTPException(status_code=504, detail=f"{provider} took too long to respond. Try again.") from None
    except APIError as error:
        logger.warning("Order assistant provider failure kind=%s", type(error).__name__)
        raise HTTPException(
            status_code=502, detail="Could not reach the order assistant provider. Check the backend log."
        ) from None
    except AssistantRunError as error:
        logger.warning("Order assistant lookup stopped reason=%s", error)
        raise HTTPException(
            status_code=502, detail=(
                "Couldn’t add that store. Try including the store name and website."
                if store_add else "The assistant could not complete this lookup. Try a specific order number."
            ),
        ) from None

    return answer
