from functools import partial
import logging
import os
import re
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response
from openai import APIError, APIStatusError, APITimeoutError, OpenAI
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.assistant.agent import AssistantRunError, OrderAnswer, answer_order_question
from app.assistant.chat_agent import answer_chat_question
from app.assistant.imported_orders import ImportedOrderLookup, lookup_imported_order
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


@router.post("/ask", response_model_exclude_none=True)
def ask_assistant(
    payload: OrderQuestion,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    response: Response,
) -> OrderAnswer:
    configured_provider = os.getenv("ASSISTANT_PROVIDER", "groq").strip().lower()
    if configured_provider == "groq":
        provider = "Groq"
        key_name = "GROQ_API_KEY"
        model = os.getenv("GROQ_MODEL", "").strip() or "openai/gpt-oss-20b"
        base_url = "https://api.groq.com/openai/v1"
        run_agent = partial(answer_chat_question, provider=provider)
    elif configured_provider == "gemini":
        provider = "Gemini"
        key_name = "GEMINI_API_KEY"
        model = os.getenv("GEMINI_MODEL", "").strip() or "gemini-3.5-flash-lite"
        base_url = "https://generativelanguage.googleapis.com/v1beta/openai/"
        run_agent = partial(answer_chat_question, provider=provider)
    elif configured_provider == "openai":
        provider = "OpenAI"
        key_name = "OPENAI_API_KEY"
        model = os.getenv("OPENAI_MODEL", "").strip() or "gpt-5.4-mini"
        base_url = None
        run_agent = answer_order_question
    else:
        logger.warning("Order assistant has an invalid ASSISTANT_PROVIDER setting")
        raise HTTPException(status_code=503, detail="The order assistant provider is not configured.")

    api_key = os.getenv(key_name, "").strip()
    if not api_key:
        logger.warning("Order assistant is missing %s", key_name)
        raise HTTPException(status_code=503, detail=f"The order assistant needs {key_name}.")

    try:
        with OpenAI(api_key=api_key, base_url=base_url, timeout=12.0, max_retries=0) as client:
            answer = run_agent(
                client,
                model,
                current_user.id,
                payload.question,
                previous_turns=[turn.model_dump() for turn in payload.previous_turns],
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
            status_code=502, detail="The assistant could not complete this lookup. Try a specific order number."
        ) from None

    response.headers["Cache-Control"] = "no-store"
    return answer
