from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, EmailStr, Field, SecretStr
from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.database import get_engine
from app.models import User
from app.passwords import hash_password


router = APIRouter(prefix="/api/auth", tags=["auth"])


class RegistrationRequest(BaseModel):
    email: EmailStr = Field(max_length=254)
    password: SecretStr = Field(min_length=15, max_length=128)


class RegisteredUser(BaseModel):
    id: UUID
    email: str


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegistrationRequest) -> RegisteredUser:
    password_hash = hash_password(payload.password.get_secret_value())
    statement = (
        insert(User)
        .values(email=payload.email, password_hash=password_hash)
        .on_conflict_do_nothing(index_elements=[func.lower(User.email)])
        .returning(User.id, User.email)
    )

    with Session(get_engine()) as session, session.begin():
        registered = session.execute(statement).one_or_none()

    if registered is None:
        raise HTTPException(status_code=409, detail="Email already registered")

    return RegisteredUser(id=registered.id, email=registered.email)
