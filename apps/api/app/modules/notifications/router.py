from __future__ import annotations

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import CurrentUser, get_current_user, get_db
from app.models import Notification
from app.modules.common import get_owned
from app.schemas.common import Page
from app.schemas.misc import NotificationOut, NotificationUpdate

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("", response_model=Page[NotificationOut])
async def list_notifications(unread_only: bool = False, limit: int = Query(default=30, ge=1, le=100),
                             user: CurrentUser = Depends(get_current_user),
                             db: AsyncSession = Depends(get_db)) -> Page[NotificationOut]:
    stmt = select(Notification).where(Notification.user_id == user.id)
    if unread_only:
        stmt = stmt.where(Notification.read_at.is_(None))
    rows = (await db.execute(stmt.order_by(Notification.created_at.desc()).limit(limit))).scalars().all()
    return Page(items=[NotificationOut.model_validate(n) for n in rows])


@router.get("/unread-count")
async def unread_count(user: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
    n = (await db.execute(select(func.count()).select_from(Notification).where(
        Notification.user_id == user.id, Notification.read_at.is_(None)))).scalar_one()
    return {"unread": n}


@router.patch("/{notification_id}", response_model=NotificationOut)
async def mark(notification_id: uuid.UUID, body: NotificationUpdate, user: CurrentUser = Depends(get_current_user),
               db: AsyncSession = Depends(get_db)) -> Notification:
    n = await get_owned(db, Notification, notification_id, user.id, what="notification")
    n.read_at = datetime.now(UTC) if body.read else None
    await db.flush()
    await db.refresh(n)
    return n


@router.post("/read-all", status_code=status.HTTP_204_NO_CONTENT)
async def read_all(user: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> Response:
    await db.execute(update(Notification).where(Notification.user_id == user.id, Notification.read_at.is_(None))
                     .values(read_at=datetime.now(UTC)))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
async def clear_all(user: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> Response:
    await db.execute(delete(Notification).where(Notification.user_id == user.id))
    return Response(status_code=status.HTTP_204_NO_CONTENT)
