from __future__ import annotations

import hmac
import html
import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Header, Query, Request, Response, status
from fastapi.responses import HTMLResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import service_session
from app.core.errors import AuthError, NotFoundError, RateLimited, UpstreamUnavailable
from app.core.redis import get_rate_limiter
from app.core.security import CurrentUser, get_current_user, get_db
from app.models import Goal, ShareLink
from app.modules.common import get_owned
from app.modules.engagement import reminders, share
from app.schemas.engagement import CronRunOut, ShareCardOut, ShareLinkCreate, ShareLinkOut

router = APIRouter(tags=["engagement"])


# ------------------------------------------------------------------------------------------- reminders
def _check_cron(authorization: str | None) -> None:
    secret = get_settings().cron_secret.get_secret_value()
    if not secret:
        raise UpstreamUnavailable("Reminders aren't configured: set CRON_SECRET.", code="CRON_NOT_CONFIGURED",
                                  retryable=False)
    supplied = (authorization or "").removeprefix("Bearer ").strip()
    if not supplied or not hmac.compare_digest(supplied.encode(), secret.encode()):
        raise AuthError("A valid cron secret is required.")


@router.post("/cron/reminders", response_model=CronRunOut, summary="Send due study reminders (scheduler only)")
@router.get("/cron/reminders", response_model=CronRunOut, include_in_schema=False)
async def cron_reminders(authorization: str | None = Header(default=None)) -> CronRunOut:
    """Called hourly by a scheduler with `Authorization: Bearer $CRON_SECRET`. Idempotent: each learner gets at
    most one reminder per local day however often this runs."""
    _check_cron(authorization)
    return CronRunOut(**await reminders.run_reminders())


@router.post("/cron/invites", include_in_schema=False)
@router.get("/cron/invites", include_in_schema=False)
async def cron_invites(authorization: str | None = Header(default=None)) -> dict[str, int]:
    """Hourly with the reminders: sends the "you're in" email to addresses invited since the last run."""
    _check_cron(authorization)
    from app.modules.early_access.service import send_invite_emails
    return await send_invite_emails()


@router.post("/cron/jobs", include_in_schema=False)
@router.get("/cron/jobs", include_in_schema=False)
async def cron_jobs(authorization: str | None = Header(default=None)) -> dict[str, int]:
    """Hourly with the reminders: finishes queued jobs whose learner closed the app (serverless mode only)."""
    _check_cron(authorization)
    from app.workers import inline
    return await inline.sweep()


def _page(title: str, body: str, form: str = "") -> HTMLResponse:
    e = html.escape
    return HTMLResponse(f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>{e(title)} · StudyPilot</title></head>
<body style="margin:0;background:#faf9f6;font:16px/26px Arial,sans-serif;color:#111827">
<main style="max-width:420px;margin:48px auto;padding:28px;background:#fff;border:1px solid #e4e1d8;border-radius:20px">
<p style="margin:0 0 16px;font-weight:700;letter-spacing:.06em">STUDYPILOT</p>
<h1 style="font-size:22px;line-height:28px;margin:0 0 8px">{e(title)}</h1><p style="margin:0 0 20px">{e(body)}</p>
{form}</main></body></html>""")


@router.get("/reminders/unsubscribe", response_class=HTMLResponse, include_in_schema=False)
async def unsubscribe_page(u: uuid.UUID, t: str = Query(max_length=64)) -> HTMLResponse:
    # A GET only shows a button: mail scanners open links, and that must not switch anything off.
    if not reminders.verify_unsubscribe(u, t):
        return _page("Link not valid", "This unsubscribe link is broken or expired. Turn reminders off under "
                                       "Notifications in StudyPilot instead.")
    form = ('<form method="post"><button type="submit" style="background:#f2d36b;color:#1f1a05;border:0;'
            'border-radius:999px;padding:12px 22px;font:700 16px Arial,sans-serif;cursor:pointer">'
            'Turn off reminder emails</button></form>')
    return _page("Stop study reminders?", "You won't get daily reminder emails any more. You can turn them back on "
                                          "under Notifications at any time.", form)


@router.post("/reminders/unsubscribe", response_class=HTMLResponse, include_in_schema=False)
async def unsubscribe(u: uuid.UUID, t: str = Query(max_length=64)) -> HTMLResponse:
    """Also serves RFC 8058 one-click unsubscribe (List-Unsubscribe-Post) from mail clients."""
    if not reminders.verify_unsubscribe(u, t):
        return _page("Link not valid", "This unsubscribe link is broken or expired.")
    await reminders.disable_reminders(u)
    return _page("Reminders off", "You won't get study reminder emails any more.")


# ------------------------------------------------------------------------------------------- share cards
@router.post("/share-links", response_model=ShareLinkOut, status_code=status.HTTP_201_CREATED)
async def create_share_link(body: ShareLinkCreate, user: CurrentUser = Depends(get_current_user),
                            db: AsyncSession = Depends(get_db)) -> ShareLinkOut:
    """Returns the goal's existing active link (updating show_name) or creates one."""
    await get_owned(db, Goal, body.goal_id, user.id, what="goal")
    link = (await db.execute(select(ShareLink).where(
        ShareLink.user_id == user.id, ShareLink.goal_id == body.goal_id, ShareLink.revoked_at.is_(None)
    ).with_for_update())).scalar_one_or_none()
    if link is None:
        link = ShareLink(user_id=user.id, goal_id=body.goal_id, token=share.new_token(), show_name=body.show_name)
        db.add(link)
    else:
        link.show_name = body.show_name
    await db.flush()
    await db.refresh(link)
    return share.link_out(link)


@router.get("/share-links", response_model=list[ShareLinkOut])
async def list_share_links(goal_id: uuid.UUID | None = None, user: CurrentUser = Depends(get_current_user),
                           db: AsyncSession = Depends(get_db)) -> list[ShareLinkOut]:
    stmt = select(ShareLink).where(ShareLink.user_id == user.id, ShareLink.revoked_at.is_(None))
    if goal_id:
        stmt = stmt.where(ShareLink.goal_id == goal_id)
    return [share.link_out(x) for x in (await db.execute(stmt.order_by(ShareLink.created_at.desc()))).scalars()]


@router.delete("/share-links/{link_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_share_link(link_id: uuid.UUID, user: CurrentUser = Depends(get_current_user),
                            db: AsyncSession = Depends(get_db)) -> Response:
    link = await get_owned(db, ShareLink, link_id, user.id, what="share link")
    link.revoked_at = link.revoked_at or datetime.now(UTC)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/public/share/{token}", response_model=ShareCardOut, summary="A public progress card (no sign-in)")
async def public_share_card(token: str, request: Request, response: Response) -> ShareCardOut:
    fwd = request.headers.get("x-forwarded-for", "")
    ip = fwd.split(",")[0].strip() or (request.client.host if request.client else "unknown")
    allowed, retry_after = await get_rate_limiter().hit(f"rl:share:{ip}", 60, 60)
    if not allowed:
        raise RateLimited(headers={"Retry-After": str(retry_after)})
    if not 16 <= len(token) <= 64 or not token.replace("-", "").replace("_", "").isalnum():
        raise NotFoundError("This progress card doesn't exist or was turned off.")
    async with service_session() as db:
        link = await share.find_active(db, token)
        card = await share.build_card(db, link)
        # Link previews (chat apps fetching Open Graph images) shouldn't inflate the count.
        if request.headers.get("x-studypilot-preview") != "1":
            await share.count_view(db, link.id)
    response.headers["Cache-Control"] = "public, max-age=60"
    return card

