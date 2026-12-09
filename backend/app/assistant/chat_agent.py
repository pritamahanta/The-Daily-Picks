import json
from uuid import UUID

from openai import OpenAI

from app.assistant.agent import MAX_TOOL_CALLS, AssistantRunError, AssistantTools, question_input
from app.assistant.answers import OrderAnswer
from app.assistant.progress import ReportProgress, ignore_progress


def chat_tools(tools: list[dict]) -> list[dict]:
    return [
        {
            "type": "function",
            "function": {
                "name": tool["name"],
                "description": tool["description"],
                "parameters": tool["parameters"],
            },
        }
        for tool in tools
    ]


def answer_chat_question(
    client: OpenAI,
    model: str,
    user_id: UUID,
    question: str,
    *,
    provider: str,
    previous_turns: list[dict[str, str]] | None = None,
    report: ReportProgress = ignore_progress,
) -> OrderAnswer:
    actions = AssistantTools(user_id, question, report)
    messages = [
        {"role": "system", "content": actions.instructions},
        {"role": "user", "content": question_input(question, previous_turns)},
    ]
    if provider == "Gemini":
        request_options = {"max_tokens": 1600}
    else:
        request_options = {
            "parallel_tool_calls": False,
            "reasoning_effort": "low",
            "max_completion_tokens": 800,
            "extra_body": {"include_reasoning": False},
        }

    remaining_calls = MAX_TOOL_CALLS
    for step in range(MAX_TOOL_CALLS + 1):
        if step:
            actions.report_progress()
        completion = client.chat.completions.create(
            model=model,
            messages=messages,
            tools=chat_tools(actions.tools),
            tool_choice="auto" if remaining_calls else "none",
            **request_options,
        )
        if not completion.choices:
            raise AssistantRunError("empty_answer")
        choice = completion.choices[0]
        if choice.finish_reason == "length":
            raise AssistantRunError("output_token_limit")

        message = choice.message
        calls = message.tool_calls or []
        if not calls:
            answer = (message.content or "").strip()
            if choice.finish_reason == "stop" and answer:
                return OrderAnswer(answer=answer)
            raise AssistantRunError("empty_answer")
        if len(calls) > remaining_calls:
            raise AssistantRunError("tool_budget_exhausted")
        if any(call.type != "function" for call in calls):
            raise AssistantRunError("unexpected_tool_calls")

        # Gemini attaches opaque thought signatures to tool calls. Replay the
        # assistant message as returned before appending the corresponding results.
        messages.append(message.model_dump(exclude_none=True))
        for call in calls:
            output = actions.call(call.function.name, call.function.arguments)
            if isinstance(output, OrderAnswer):
                return output
            messages.append({"role": "tool", "tool_call_id": call.id, "content": json.dumps(output)})
        remaining_calls -= len(calls)

    raise AssistantRunError("tool_budget_exhausted")
