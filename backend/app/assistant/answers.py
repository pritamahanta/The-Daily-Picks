from pydantic import BaseModel

from app.assistant.explore_action import ExploreUpdate, StoreExploreResult
from app.assistant.store_removal import StoreRemovalItem, StoreRemovalResult
from app.assistant.tools import DeliveryEmailDraft, RefundEmailDraft
from app.stores.routes import SaveStoreRequest


class OrderAnswer(BaseModel):
    answer: str
    draft: DeliveryEmailDraft | None = None
    local_only: bool | None = None
    show_stores: bool | None = None
    store_proposal: SaveStoreRequest | None = None
    store_removal: list[StoreRemovalItem] | None = None
    explore_update: ExploreUpdate | None = None

    @classmethod
    def with_explore_update(cls, action: StoreExploreResult) -> "OrderAnswer":
        return cls(answer=action.answer, explore_update=action.update)

    @classmethod
    def with_store_removal(cls, action: StoreRemovalResult) -> "OrderAnswer":
        return cls(answer=action.answer, store_removal=action.stores)

    @classmethod
    def with_draft(cls, draft: DeliveryEmailDraft, *, local_only: bool | None = None) -> "OrderAnswer":
        topic = "refund follow-up" if isinstance(draft, RefundEmailDraft) else "delivery update"
        return cls(answer=f"Here’s a {topic} email you can review.", draft=draft, local_only=local_only)
