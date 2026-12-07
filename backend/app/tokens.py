import os
from datetime import UTC, datetime, timedelta
from uuid import UUID

import jwt


ACCESS_TOKEN_TTL_SECONDS = 900
TOKEN_ALGORITHM = "HS256"
TOKEN_ISSUER = "the-daily-picks"
TOKEN_AUDIENCE = "the-daily-picks-api"


def get_signing_key() -> bytes | None:
    key = os.getenv("AUTH_SECRET", "").strip().encode("utf-8")
    return key if len(key) >= 32 else None


def create_access_token(user_id: UUID, signing_key: bytes) -> str:
    now = datetime.now(UTC)
    return jwt.encode(
        {
            "sub": str(user_id),
            "iat": now,
            "exp": now + timedelta(seconds=ACCESS_TOKEN_TTL_SECONDS),
            "iss": TOKEN_ISSUER,
            "aud": TOKEN_AUDIENCE,
        },
        signing_key,
        algorithm=TOKEN_ALGORITHM,
    )


def read_access_token_subject(token: str, signing_key: bytes) -> UUID:
    claims = jwt.decode(
        token,
        signing_key,
        algorithms=[TOKEN_ALGORITHM],
        issuer=TOKEN_ISSUER,
        audience=TOKEN_AUDIENCE,
        options={"require": ["sub", "iat", "exp", "iss", "aud"]},
    )
    return UUID(claims["sub"])
