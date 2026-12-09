import json
from uuid import UUID

from openai import OpenAI

from app.assistant.agent import (
    ASK_TOOLS,
    INSTRUCTIONS,
    MAX_TOOL_CALLS,
    AssistantRunError,
    OrderAnswer,
    question_input,
)
from app.assistant.explore_action import (
    OPEN_STORE_IN_EXPLORE_TOOL,
    UPDATE_EXPLORE_VIEW_TOOL,
    open_store_in_explore,
    update_explore_view,
)
from app.assistant.progress import TOOL_PROGRESS, ReportProgress, ignore_progress
from app.assistant.store_actions import (
    FIND_STORE_TOOL,
    SELECT_STORE_TOOL,
    StoreActionResult,
    find_store,
    is_store_add_request,
    select_store,
)
from app.assistant.store_removal import PREPARE_STORE_REMOVAL_TOOL, prepare_store_removal
from app.assistant.tools import DeliveryEmailDraft, call_tool


*CHAT_TOOLS, CHAT_FIND_STORE_TOOL, CHAT_SELECT_STORE_TOOL = [
    {
        "type": "function",
        "function": {
            "name": tool["name"],
            "description": tool["description"],
            "parameters": tool["parameters"],
        },
    }
    for tool in [*ASK_TOOLS, FIND_STORE_TOOL, SELECT_STORE_TOOL]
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
    store_add = is_store_add_request(question)
    lookup = None
    messages = [
        {"role": "system", "content": INSTRUCTIONS},
        {"role": "user", "content": question_input(question, None if store_add else previous_turns)},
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
    for _ in range(MAX_TOOL_CALLS + 1):
        if _:
            report("Comparing store websites…" if lookup else "Preparing your reply…")
        tools = [CHAT_SELECT_STORE_TOOL if lookup else CHAT_FIND_STORE_TOOL] if store_add else CHAT_TOOLS
        completion = client.chat.completions.create(
            model=model,
            messages=messages,
            tools=tools,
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
        if any(call.type != "function" for call in calls) or (store_add and len(calls) != 1):
            raise AssistantRunError("unexpected_tool_calls")

        # Gemini attaches opaque thought signatures to tool calls. Replay the
        # assistant message as returned before appending the corresponding results.
        messages.append(message.model_dump(exclude_none=True))
        for call in calls:
            if progress := TOOL_PROGRESS.get(call.function.name):
                report(progress)
            if store_add:
                if lookup is None and call.function.name == FIND_STORE_TOOL["name"]:
                    action = find_store(question, call.function.arguments, report=report)
                    if isinstance(action, StoreActionResult):
                        return OrderAnswer(answer=action.answer, store_proposal=action.store_proposal)
                    lookup = action
                    output = lookup.tool_output()
                elif lookup is not None and call.function.name == SELECT_STORE_TOOL["name"]:
                    action = select_store(lookup, call.function.arguments)
                    return OrderAnswer(answer=action.answer, store_proposal=action.store_proposal)
                else:
                    raise AssistantRunError("unexpected_store_tool")
            elif call.function.name == PREPARE_STORE_REMOVAL_TOOL["name"]:
                action = prepare_store_removal(user_id, question, call.function.arguments)
                return OrderAnswer.with_store_removal(action)
            elif call.function.name == OPEN_STORE_IN_EXPLORE_TOOL["name"]:
                action = open_store_in_explore(user_id, call.function.arguments)
                return OrderAnswer.with_explore_update(action)
            elif call.function.name == UPDATE_EXPLORE_VIEW_TOOL["name"]:
                action = update_explore_view(user_id, call.function.arguments)
                return OrderAnswer.with_explore_update(action)
            else:
                output = call_tool(user_id, call.function.name, call.function.arguments)
            if isinstance(output, DeliveryEmailDraft):
                return OrderAnswer.with_draft(output)
            messages.append({"role": "tool", "tool_call_id": call.id, "content": json.dumps(output)})
        remaining_calls -= len(calls)

    raise AssistantRunError("tool_budget_exhausted")
