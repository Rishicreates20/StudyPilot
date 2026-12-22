from __future__ import annotations

import html
import uuid

from fastapi import APIRouter, Query, Request, status
from fastapi.responses import HTMLResponse

from app.core import quotas
from app.core.config import get_settings
from app.core.errors import RateLimited
from app.modules.early_access import service
from app.schemas.early_access import EarlyAccessCreate, EarlyAccessOut

router = APIRouter(tags=["early-access"])


def _client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for", "")
    return fwd.split(",")[0].strip() or (request.client.host if request.client else "unknown")


@router.post("/early-access", response_model=EarlyAccessOut, status_code=status.HTTP_201_CREATED,
             summary="Join the early-access list (public, no sign-in)")
async def join_early_access(body: EarlyAccessCreate, request: Request) -> EarlyAccessOut:
    """Adds the address to the early-access list, or corrects its details if it's already there. Sends a
    confirmation email when email is configured. Limited per client IP."""
    limit = get_settings().early_access_rate_limit_per_minute
    if limit > 0:
        start, end = quotas.minute_window()
        count = await quotas.hit("early_access:minute", _client_ip(request), start)
        if count is not None and count > limit:
            raise RateLimited("Too many sign-ups from here. Wait a minute and try again.",
                              headers={"Retry-After": quotas._retry_after(end)})
    if body.website:  # the hidden spam-trap field: look successful, store nothing
        return EarlyAccessOut(referral_code=service.new_referral_code(), confirmation_email_sent=False, invited=False)
    return await service.submit(body)


def _page(title: str, body: str, form: str = "") -> HTMLResponse:
    e = html.escape
    home = e(get_settings().public_web_base_url.rstrip("/") + "/")
    return HTMLResponse(f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>{e(title)} · StudyPilot</title></head>
<body style="margin:0;background:#faf9f6;font:16px/26px Arial,sans-serif;color:#111827">
<main style="max-width:420px;margin:48px auto;padding:28px;background:#fff;border:1px solid #e4e1d8;border-radius:20px">
<p style="margin:0 0 16px;font-weight:700;letter-spacing:.06em">STUDYPILOT</p>
<h1 style="font-size:22px;line-height:28px;margin:0 0 8px">{e(title)}</h1><p style="margin:0 0 20px">{e(body)}</p>
{form}<p style="margin:20px 0 0;font-size:14px"><a href="{home}" style="color:#1d4ed8">Go to StudyPilot</a></p>
</main></body></html>""")


def _button(label: str, *, danger: bool = False) -> str:
    colours = "background:#fbebeb;color:#7f1d1d" if danger else "background:#f2d36b;color:#1f1a05"
    return (f'<form method="post"><button type="submit" style="{colours};border:0;border-radius:999px;'
            f'padding:12px 22px;font:700 16px Arial,sans-serif;cursor:pointer">{html.escape(label)}</button></form>')


_BROKEN = ("Link not valid",
           "This link is broken or out of date. Use the newest email from StudyPilot, or sign up again.")


@router.get("/early-access/confirm", response_class=HTMLResponse, include_in_schema=False)
async def confirm_page(id: uuid.UUID, t: str = Query(max_length=64)) -> HTMLResponse:  # noqa: A002
    # A GET only shows a button: mail scanners open links, and that must not confirm anything.
    if not service.verify_link("confirm", id, t):
        return _page(*_BROKEN)
    return _page("Confirm your email", "One tap and you're on the early-access list.", _button("Confirm my email"))


@router.post("/early-access/confirm", response_class=HTMLResponse, include_in_schema=False)
async def confirm(id: uuid.UUID, t: str = Query(max_length=64)) -> HTMLResponse:  # noqa: A002
    if not service.verify_link("confirm", id, t) or not await service.confirm(id):
        return _page(*_BROKEN)
    return _page("You're on the list", "Thanks. We'll email you when your early-access group opens.")


@router.get("/early-access/delete", response_class=HTMLResponse, include_in_schema=False)
async def delete_page(id: uuid.UUID, t: str = Query(max_length=64)) -> HTMLResponse:  # noqa: A002
    if not service.verify_link("delete", id, t):
        return _page(*_BROKEN)
    body = "We'll remove your name, email and answers from the early-access list. You can sign up again later."
    return _page("Delete your details?", body, _button("Delete my details", danger=True))


@router.post("/early-access/delete", response_class=HTMLResponse, include_in_schema=False)
async def delete(id: uuid.UUID, t: str = Query(max_length=64)) -> HTMLResponse:  # noqa: A002
    if not service.verify_link("delete", id, t):
        return _page(*_BROKEN)
    await service.delete_signup(id)
    return _page("Details deleted", "Your details are off the early-access list. We won't email you about it again.")
