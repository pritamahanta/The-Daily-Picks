import asyncio
from collections.abc import Callable
import json
import logging
from threading import Event

from fastapi import HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool

logger = logging.getLogger(__name__)
STREAM_TYPE = "application/x-ndjson"
ReportProgress = Callable[[str], None]

TOOL_PROGRESS = {
    "show_store_inventory": "Checking your saved stores…",
    "look_up_imported_order": "Checking your saved order updates…",
    "read_my_stores": "Checking your saved stores…",
    "prepare_store_removal": "Matching the stores you want to remove…",
    "list_orders": "Checking your orders…",
    "search_purchases": "Looking up your purchase…",
    "get_shipments": "Checking shipment updates…",
    "read_order_refunds": "Checking refund updates…",
    "read_monthly_spending": "Checking your spending history…",
    "read_saved_items": "Checking your saved items…",
    "read_shopping_preferences": "Checking your shopping preferences…",
    "read_connections": "Checking your Gmail connection…",
    "update_explore_view": "Updating your Explore filters…",
    "open_store_in_explore": "Looking up products from that store…",
    "search_explore": "Searching products in your saved stores…",
    "draft_delivery_email": "Drafting a delivery email…",
    "draft_refund_email": "Drafting a refund email…",
    "find_store": "Checking the store name…",
}


def ignore_progress(_message: str) -> None:
    pass


class AskStreamClosed(Exception):
    pass


def stream_ask(run: Callable[[ReportProgress], BaseModel]) -> StreamingResponse:
    async def events():
        loop = asyncio.get_running_loop()
        pending: asyncio.Queue[dict] = asyncio.Queue()
        closed = Event()

        def emit(event: dict) -> None:
            if closed.is_set():
                raise AskStreamClosed()
            loop.call_soon_threadsafe(pending.put_nowait, event)

        def report(message: str) -> None:
            emit({"type": "progress", "message": message})

        def answer_request() -> None:
            try:
                answer = run(report)
                event = {"type": "answer", "answer": answer.model_dump(mode="json", exclude_none=True)}
            except AskStreamClosed:
                return
            except HTTPException as error:
                event = {"type": "error", "status": error.status_code}
            except Exception:
                logger.exception("Ask stream failed")
                event = {"type": "error", "status": 500}
            if not closed.is_set():
                loop.call_soon_threadsafe(pending.put_nowait, event)

        worker = asyncio.create_task(run_in_threadpool(answer_request))
        try:
            while True:
                event = await pending.get()
                yield json.dumps(event, ensure_ascii=False) + "\n"
                if event["type"] != "progress":
                    break
            await worker
        finally:
            closed.set()
            if not worker.done():
                worker.cancel()

    return StreamingResponse(
        events(),
        media_type=STREAM_TYPE,
        headers={"Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no"},
    )
