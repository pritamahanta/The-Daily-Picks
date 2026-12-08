from functools import lru_cache
import os
from pathlib import Path
from typing import Literal

from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from sqlalchemy.exc import SQLAlchemyError

from app.assistant.routes import router as assistant_router
from app.collections.routes import router as collections_router
from app.current_user import router as current_user_router
from app.database import get_engine
from app.explore.routes import router as explore_router
from app.gmail.order_update_preview import router as gmail_order_update_router
from app.gmail.receipt_import import router as gmail_receipt_import_router
from app.gmail.routes import router as gmail_router
from app.gmail.sending import router as gmail_send_router
from app.login import router as login_router
from app.preferences.routes import router as preferences_router
from app.purchases.routes import router as purchases_router
from app.receipts.addresses import router as receipt_addresses_router
from app.receipts.inbox import router as receipt_inbox_router
from app.receipts.postmark import router as postmark_router
from app.refunds.routes import router as refunds_router
from app.registration import router as registration_router
from app.shipments.routes import router as shipments_router
from app.stores.routes import router as stores_router


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"


app = FastAPI(title="The Daily Picks API")
app.include_router(registration_router)
app.include_router(login_router)
app.include_router(current_user_router)
app.include_router(stores_router)
app.include_router(collections_router)
app.include_router(preferences_router)
app.include_router(purchases_router)
app.include_router(shipments_router)
app.include_router(refunds_router)
app.include_router(receipt_addresses_router)
app.include_router(receipt_inbox_router)
app.include_router(postmark_router)
app.include_router(assistant_router)
app.include_router(explore_router)
app.include_router(gmail_router)
app.include_router(gmail_receipt_import_router)
app.include_router(gmail_send_router)
app.include_router(gmail_order_update_router)


@app.exception_handler(RequestValidationError)
async def handle_validation_error(
    _request: Request, error: RequestValidationError
) -> JSONResponse:
    # Validation failures must not include submitted passwords or request bodies.
    details = [
        {key: issue[key] for key in ("type", "loc", "msg")}
        for issue in error.errors()
    ]
    return JSONResponse(status_code=422, content={"detail": details})

frontend_origin = os.getenv("FRONTEND_ORIGIN", "").strip()
if frontend_origin:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[frontend_origin],
        allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE"],
        allow_headers=["Authorization"],
    )


@app.get("/api/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse()


@lru_cache(maxsize=1)
def release_schema_heads() -> frozenset[str]:
    migrations = Path(__file__).resolve().parents[1] / "migrations"
    return frozenset(ScriptDirectory(str(migrations)).get_heads())


@app.get("/api/ready", response_model=HealthResponse)
def ready() -> HealthResponse:
    try:
        with get_engine().connect() as connection:
            database_heads = frozenset(MigrationContext.configure(connection).get_current_heads())
    except SQLAlchemyError as error:
        raise HTTPException(status_code=503, detail="Database unavailable") from error

    if database_heads != release_schema_heads():
        raise HTTPException(status_code=503, detail="Database migrations do not match this release.")
    return HealthResponse()


frontend_dist = os.getenv("FRONTEND_DIST_DIR")
if frontend_dist:
    dist_path = Path(frontend_dist)
    if not (dist_path / "index.html").is_file():
        raise RuntimeError("FRONTEND_DIST_DIR must contain a built frontend with index.html.")
    app.mount("/", StaticFiles(directory=dist_path, html=True), name="frontend")
