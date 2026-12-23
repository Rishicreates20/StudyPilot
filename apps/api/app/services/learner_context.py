"""Load the learner's saved preparation profile for AI prompts, so no request has to restate it."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Profile
from app.schemas.profile import format_learner_context


async def learner_context_lines(db: AsyncSession, user_id: uuid.UUID) -> list[str]:
    prefs = (await db.execute(select(Profile.preferences).where(Profile.id == user_id))).scalar_one_or_none()
    return format_learner_context(prefs)
