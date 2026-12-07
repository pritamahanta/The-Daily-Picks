import json
from uuid import UUID

from openai import OpenAI

from app.assistant.agent import INSTRUCTIONS, MAX_TOOL_CALLS, AssistantRunError, question_input
from app.assistant.tools import TOOLS, call_tool


CHAT_TOOLS = [
    {
        "type": "function",
        "function": {
            "name": tool["name"],
            "description": tool["description"],
            "parameters": tool["parameters"],
        },
    }
    for tool in TOOLS
]


def answer_groq_question(
    client: OpenAI,
    model: str,
    user_id: UUID,
    question: str,
    *,
    previous_turns: list[dict[str, str]] | None = None,
) -> str:
    messages = [
        {"role": "system", "content": INSTRUCTIONS},
        {"role": "user", "content": question_input(question, previous_turns)},
    ]
    for step in range(MAX_TOOL_CALLS + 1):
        completion = client.chat.completions.create(
            model=model,
            messages=messages,
            tools=CHAT_TOOLS,
            tool_choice="none" if step == MAX_TOOL_CALLS else "auto",
            parallel_tool_calls=False,
            reasoning_effort="low",
            max_completion_tokens=800,
            extra_body={"include_reasoning": False},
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
                return answer
            raise AssistantRunError("empty_answer")
        if step == MAX_TOOL_CALLS:
            raise AssistantRunError("tool_budget_exhausted")
        if len(calls) != 1 or calls[0].type != "function":
            raise AssistantRunError("unexpected_tool_calls")

        call = calls[0]
        output = call_tool(user_id, call.function.name, call.function.arguments)
        messages.append({
            "role": "assistant",
            "content": message.content,
            "tool_calls": [call.model_dump(include={"id", "type", "function"})],
        })
        messages.append({"role": "tool", "tool_call_id": call.id, "content": json.dumps(output)})

    raise AssistantRunError("tool_budget_exhausted")
