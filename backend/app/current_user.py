from typing import Annotated
from uuid import UUID

import jwt
from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_engine
from app.models import User
from app.tokens import get_signing_key, read_access_token_subject


router = APIRouter(prefix="/api/auth", tags=["auth"])
bearer = HTTPBearer(auto_error=False)


class CurrentUser(BaseModel):
    id: UUID
    email: str


def unauthorized() -> HTTPException:
    return HTTPException(
        status_code=401,
        detail="Invalid or missing access token",
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> CurrentUser:
    if credentials is None:
        raise unauthorized()

    signing_key = get_signing_key()
    if signing_key is None:
        raise HTTPException(status_code=503, detail="Authentication is not configured")

    try:
        user_id = read_access_token_subject(credentials.credentials, signing_key)
    except (jwt.InvalidTokenError, ValueError) as error:
        raise unauthorized() from error

    with Session(get_engine()) as session:
        user = session.execute(
            select(User.id, User.email).where(User.id == user_id)
        ).one_or_none()

    if user is None:
        raise unauthorized()

    return CurrentUser(id=user.id, email=user.email)


@router.get("/me")
def me(
    response: Response,
    current_user: Annotated[CurrentUser, Depends(get_current_user)],
) -> CurrentUser:
    response.headers["Cache-Control"] = "no-store"
    return current_user
