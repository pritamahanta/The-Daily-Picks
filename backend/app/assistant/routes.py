import logging
import os
import re
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response
from openai import APIError, APIStatusError, APITimeoutError, OpenAI
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.assistant.agent import AssistantRunError, answer_order_question
from app.current_user import CurrentUser, get_current_user


router = APIRouter(prefix="/api/assistant", tags=["assistant"])
logger = logging.getLogger(__name__)


def provider_error_message(status_code: int, code: str) -> str:
    if code == "credit_balance_exhausted":
        return "The OpenAI API credit balance is exhausted. Check API billing to restore access."
    if code in {
        "insufficient_quota",
        "organization_usage_limit_exceeded",
        "organization_spend_limit_exceeded",
        "project_spend_limit_exceeded",
        "api_key_spend_limit_exceeded",
    }:
        return "The OpenAI API quota or spend limit was reached. Check billing and usage limits."
    if status_code == 401:
        return "OpenAI rejected the API credentials. Check the server's API key."
    if code == "model_not_found":
        return "The OpenAI project cannot access the configured model. Check its model access."
    if status_code == 403:
        return "OpenAI denied the request. Check the API project permissions."
    if status_code == 429:
        return "OpenAI is rate-limiting the order assistant. Wait briefly and try again."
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


class OrderAnswer(BaseModel):
    answer: str


@router.post("/ask")
def ask_assistant(
    payload: OrderQuestion,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
    response: Response,
) -> OrderAnswer:
    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not api_key:
        raise HTTPException(status_code=503, detail="The order assistant is not configured.")

    model = os.getenv("OPENAI_MODEL", "").strip() or "gpt-5.4-mini"
    try:
        with OpenAI(api_key=api_key, timeout=12.0, max_retries=0) as client:
            answer = answer_order_question(
                client,
                model,
                current_user.id,
                payload.question,
                previous_turns=[turn.model_dump() for turn in payload.previous_turns],
            )
    except APIStatusError as error:
        code = error.code if isinstance(error.code, str) else ""
        safe_code = code if re.fullmatch(r"[a-z][a-z0-9_]{0,63}", code) else "unknown"
        logger.warning("Order assistant provider error status=%s code=%s", error.status_code, safe_code)
        raise HTTPException(
            status_code=502, detail=provider_error_message(error.status_code, safe_code)
        ) from None
    except APITimeoutError:
        logger.warning("Order assistant provider timeout")
        raise HTTPException(status_code=504, detail="OpenAI took too long to respond. Try again.") from None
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
    return OrderAnswer(answer=answer)
