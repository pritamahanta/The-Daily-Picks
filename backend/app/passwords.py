from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerificationError


_hasher = PasswordHasher(
    time_cost=2,
    memory_cost=19 * 1024,
    parallelism=1,
    type=Type.ID,
)


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    if password_hash is None:
        return False

    try:
        return _hasher.verify(password_hash, password)
    except (InvalidHashError, VerificationError):
        return False
