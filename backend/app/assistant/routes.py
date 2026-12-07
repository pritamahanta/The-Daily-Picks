import os
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response
from openai import APIError, OpenAI
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.assistant.agent import AssistantRunError, answer_order_question
from app.current_user import CurrentUser, get_current_user


router = APIRouter(prefix="/api/assistant", tags=["assistant"])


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
    except (APIError, AssistantRunError):
        raise HTTPException(status_code=502, detail="The order assistant could not finish this lookup.") from None

    response.headers["Cache-Control"] = "no-store"
    return OrderAnswer(answer=answer)
