from typing import Annotated, get_args

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.current_user import CurrentUser, get_current_user
from app.database import get_engine
from app.preferences.models import ShoppingPreferences
from app.preferences.profile import Color, Fit, PreferenceProfile, Style, load_preferences

router = APIRouter(prefix="/api/preferences", tags=["preferences"])
SignedIn = Annotated[CurrentUser, Depends(get_current_user)]


class PreferenceOptions(BaseModel):
    fits: tuple[Fit, ...] = get_args(Fit)
    colors: tuple[Color, ...] = get_args(Color)
    styles: tuple[Style, ...] = get_args(Style)


class PreferenceSettings(BaseModel):
    profile: PreferenceProfile
    options: PreferenceOptions = PreferenceOptions()


@router.get("")
def read_preferences(current_user: SignedIn, response: Response) -> PreferenceSettings:
    response.headers["Cache-Control"] = "no-store"
    return PreferenceSettings(profile=load_preferences(current_user.id))


@router.put("")
def save_preferences(profile: PreferenceProfile, current_user: SignedIn, response: Response) -> PreferenceProfile:
    values = profile.model_dump()
    statement = (
        insert(ShoppingPreferences).values(user_id=current_user.id, **values)
        .on_conflict_do_update(index_elements=[ShoppingPreferences.user_id], set_=values)
    )
    with Session(get_engine()) as session, session.begin():
        session.execute(statement)
    response.headers["Cache-Control"] = "no-store"
    return profile
