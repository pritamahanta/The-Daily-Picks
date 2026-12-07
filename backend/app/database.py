import os
from functools import lru_cache

from sqlalchemy import create_engine
from sqlalchemy.engine import Engine, URL, make_url
from sqlalchemy.exc import ArgumentError


def database_url() -> URL:
    value = os.getenv("DATABASE_URL", "").strip()
    if not value:
        raise ArgumentError("Set DATABASE_URL to a PostgreSQL connection URL.")

    url = make_url(value)
    if url.get_backend_name() not in {"postgres", "postgresql"}:
        raise ArgumentError("DATABASE_URL must use PostgreSQL.")

    return url.set(drivername="postgresql+psycopg")


@lru_cache(maxsize=1)
def get_engine() -> Engine:
    return create_engine(
        database_url(),
        pool_pre_ping=True,
        pool_timeout=3,
        connect_args={"connect_timeout": 3},
    )
