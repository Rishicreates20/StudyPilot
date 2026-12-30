from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Profile
from app.modules.history import store


async def save_answer(db: AsyncSession, user_id: uuid.UUID, **row: Any) -> uuid.UUID | None:
    """Keep a question and its answer, unless the account is gone.

    Account deletion locks the profile row before it clears the history, so holding a share of that lock while saving
    means a question answered during a deletion is either cleared with the rest or not saved at all."""
    if store.enabled() and await db.scalar(
            select(Profile.id).where(Profile.id == user_id).with_for_update(read=True, key_share=True)):
        return await store.save(user_id, **row)
    return None
