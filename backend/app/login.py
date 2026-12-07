from typing import Literal

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, EmailStr, Field, SecretStr
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_engine
from app.models import User
from app.passwords import hash_password, verify_password
from app.tokens import ACCESS_TOKEN_TTL_SECONDS, create_access_token, get_signing_key


router = APIRouter(prefix="/api/auth", tags=["auth"])

# Keep the work comparable when there is no password hash to verify.
_dummy_password_hash = hash_password("unused-login-placeholder")


class LoginRequest(BaseModel):
    email: EmailStr = Field(max_length=254)
    password: SecretStr = Field(min_length=1, max_length=128)


class LoginResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int = ACCESS_TOKEN_TTL_SECONDS


@router.post("/login")
def login(payload: LoginRequest, response: Response) -> LoginResponse:
    signing_key = get_signing_key()
    if signing_key is None:
        raise HTTPException(status_code=503, detail="Login is not configured")

    statement = select(User.id, User.password_hash).where(
        func.lower(User.email) == func.lower(payload.email)
    )
    with Session(get_engine()) as session:
        user = session.execute(statement).one_or_none()

    password_hash = (user.password_hash if user is not None else None) or _dummy_password_hash
    valid_password = verify_password(payload.password.get_secret_value(), password_hash)
    if not valid_password or user is None or not user.password_hash:
        raise HTTPException(status_code=401, detail="Invalid email or password")

    response.headers["Cache-Control"] = "no-store"
    return LoginResponse(access_token=create_access_token(user.id, signing_key))
