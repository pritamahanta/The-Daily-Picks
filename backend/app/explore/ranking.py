from decimal import Decimal
import re
from typing import get_args

from app.preferences.profile import Fit, PreferenceProfile

_COLORS = {
    "black": {"black", "charcoal"},
    "white": {"white", "ivory", "cream"},
    "gray": {"gray", "grey", "charcoal"},
    "brown": {"brown", "tan", "beige", "chocolate", "mocha"},
    "blue": {"blue", "navy", "indigo"},
    "green": {"green", "olive", "sage"},
    "red": {"red", "burgundy", "maroon"},
    "pink": {"pink"},
    "yellow": {"yellow", "mustard"},
    "purple": {"purple", "lavender", "lilac"},
    "orange": {"orange", "rust"},
    "neutral": {"neutral", "black", "white", "grey", "gray", "charcoal", "beige", "ivory", "cream", "tan", "brown"},
}
_STYLES = {
    "casual": {"casual", "everyday", "laid back"},
    "formal": {"formal", "tailored", "dress shirt", "office wear"},
    "streetwear": {"streetwear", "street wear", "street style"},
    "minimal": {"minimal", "minimalist", "minimalistic", "solid"},
    "ethnic": {"ethnic", "traditional", "chikankari", "kurta", "kurti", "kurtas", "kurtis"},
    "sporty": {"sporty", "athletic", "activewear", "training", "workout"},
}
_COLOR_WORDS = set.union(*_COLORS.values())


def color_words(text: str) -> set[str]:
    return _COLOR_WORDS.intersection(re.findall(r"[a-z]+", text.lower()))


def padded_words(text: str) -> str:
    return " " + " ".join(re.findall(r"[a-z0-9]+", text.lower())) + " "


def has_styles(text: str, styles: list[str] | tuple[str, ...]) -> bool:
    return any(f" {word} " in text for style in styles for word in _STYLES[style])


def is_style(term: str) -> bool:
    return term in _STYLES


def preferences_for_query(
    profile: PreferenceProfile, query: str, *, budget_specified: bool, fit_specified: bool
) -> PreferenceProfile:
    return profile.model_copy(update={
        "budget_paise": None if budget_specified else profile.budget_paise,
        "fits": [] if fit_specified else profile.fits,
        "colors": [] if color_words(query) else profile.colors,
        "styles": [] if has_styles(padded_words(query), tuple(_STYLES)) else profile.styles,
    })


def preference_score(profile: PreferenceProfile, name: str, description: str, max_price: Decimal | None) -> int:
    text = padded_words(f"{name} {description}")
    title_colors = color_words(name)
    budget_match = (
        profile.budget_paise is not None and max_price is not None
        and max_price * 100 <= profile.budget_paise
    )
    fit_match = any(f" {fit} " in text for fit in profile.fits)
    color_match = any(_COLORS[color] & title_colors for color in profile.colors)
    style_match = has_styles(text, profile.styles)
    return 3 * fit_match + 2 * color_match + 2 * style_match + budget_match


# These traits come from retailer listing titles and descriptions, never image guesses.
_MATERIALS_AND_PATTERNS = {
    "cotton", "linen", "denim", "fleece", "wool", "corduroy", "leather", "suede",
    "embroidered", "striped", "checked", "floral", "graphic", "washed", "ribbed", "quilted",
}


def saved_signal_groups(profile: PreferenceProfile, query: str, fit_specified: bool) -> set[str]:
    groups = {"detail"}
    if not profile.fits and not fit_specified:
        groups.add("fit")
    if not profile.colors and not color_words(query):
        groups.add("color")
    if not profile.styles and not has_styles(padded_words(query), tuple(_STYLES)):
        groups.add("style")
    return groups


def saved_product_traits(name: str, description: str, groups: set[str]) -> set[tuple[str, str]]:
    title = padded_words(name)
    text = padded_words(f"{name} {description}")
    traits = {("detail", detail) for detail in _MATERIALS_AND_PATTERNS if f" {detail} " in text}
    if "fit" in groups:
        traits.update(("fit", fit) for fit in get_args(Fit) if f" {fit} " in text)
    if "color" in groups:
        colors = color_words(title)
        traits.update(("color", color) for color, aliases in _COLORS.items() if color != "neutral" and colors & aliases)
    if "style" in groups:
        traits.update(("style", style) for style in _STYLES if has_styles(text, [style]))
    return traits
