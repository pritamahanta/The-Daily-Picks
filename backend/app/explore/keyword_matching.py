import re

_STYLES = {
    "casual": {"casual", "everyday", "laid back"},
    "formal": {"formal", "tailored", "dress shirt", "office wear"},
    "streetwear": {"streetwear", "street wear", "street style"},
    "minimal": {"minimal", "minimalist", "minimalistic", "solid"},
    "ethnic": {"ethnic", "traditional", "chikankari", "kurta", "kurti", "kurtas", "kurtis"},
    "sporty": {"sporty", "athletic", "activewear", "training", "workout"},
}


def padded_words(text: str) -> str:
    return " " + " ".join(re.findall(r"[a-z0-9]+", text.lower())) + " "


def has_styles(text: str, styles: list[str] | tuple[str, ...]) -> bool:
    return any(f" {word} " in text for style in styles for word in _STYLES[style])


def is_style(term: str) -> bool:
    return term in _STYLES
