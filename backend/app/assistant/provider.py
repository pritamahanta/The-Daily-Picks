from dataclasses import dataclass
import os


@dataclass(frozen=True)
class AssistantProvider:
    name: str
    key_name: str
    model: str
    base_url: str | None
    api_key: str


def load_assistant_provider(configured: str | None = None) -> AssistantProvider | None:
    configured = (configured or os.getenv("ASSISTANT_PROVIDER", "groq")).strip().lower()
    if configured == "groq":
        name, default_model, base_url = "Groq", "openai/gpt-oss-20b", "https://api.groq.com/openai/v1"
    elif configured == "gemini":
        name, default_model, base_url = "Gemini", "gemini-3.5-flash-lite", "https://generativelanguage.googleapis.com/v1beta/openai/"
    elif configured == "openai":
        name, default_model, base_url = "OpenAI", "gpt-5.4-mini", None
    else:
        return None

    key_name = f"{configured.upper()}_API_KEY"
    return AssistantProvider(
        name=name,
        key_name=key_name,
        model=os.getenv(f"{configured.upper()}_MODEL", "").strip() or default_model,
        base_url=base_url,
        api_key=os.getenv(key_name, "").strip(),
    )
