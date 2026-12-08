from typing import Literal, get_args
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy.orm import Session

from app.database import get_engine
from app.preferences.models import ShoppingPreferences

Fit = Literal["boxy", "oversized", "cropped", "relaxed", "slim"]
Color = Literal["neutral", "black", "white", "gray", "brown", "blue", "green", "red", "pink", "yellow", "purple", "orange"]
Style = Literal["casual", "formal", "streetwear", "minimal", "ethnic", "sporty"]


class PreferenceProfile(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")

    budget_paise: int | None = Field(default=None, gt=0, le=999_999_999, strict=True)
    fits: list[Fit] = Field(default_factory=list, max_length=len(get_args(Fit)))
    colors: list[Color] = Field(default_factory=list, max_length=len(get_args(Color)))
    styles: list[Style] = Field(default_factory=list, max_length=len(get_args(Style)))

    @field_validator("fits", "colors", "styles")
    @classmethod
    def unique_choices(cls, values: list[str]) -> list[str]:
        return list(dict.fromkeys(values))


def load_preferences(user_id: UUID) -> PreferenceProfile:
    with Session(get_engine()) as session:
        profile = session.get(ShoppingPreferences, user_id)
        return PreferenceProfile.model_validate(profile) if profile else PreferenceProfile()
