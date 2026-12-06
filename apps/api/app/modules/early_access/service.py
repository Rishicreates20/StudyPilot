"""Pre-launch early access: the interest form, a double opt-in email, self-service deletion and invite gating.

Students fill in the form on the website (POST /api/v1/early-access). Each email address gets one row; sending the
form again corrects the details but never the consent record or the first attribution. A confirmation email (when
an email provider and a signing secret are set) carries two links, both signed with HMAC so no token is stored:
confirm the address, or delete the row. Both open a page with a button, because mail scanners open links and
that must not confirm or delete anything.

With INVITE_ONLY=1, `is_invited` decides who may use the app: addresses whose row has invited_at set, plus
FOUNDER_EMAILS. The founder invites a cohort by setting invited_at (see migrations/sql/0005_early_access.sql).
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import html
import logging
import secrets
import time
import uuid
from datetime import UTC, datetime, timedelta
from typing import Literal
from urllib.parse import urlencode

from sqlalchemy import delete, select, update

from app.core.config import get_settings
from app.core.database import service_session
from app.models import EarlyAccessSignup
from app.schemas.early_access import EarlyAccessCreate, EarlyAccessOut
from app.services.email import Email, EmailSendError, email_enabled, send_email

log = logging.getLogger("studypilot.early_access")

Purpose = Literal["confirm", "delete"]
_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O or 1/I: codes get read aloud and typed
RESEND_AFTER = timedelta(hours=1)
_INVITED_TTL_SECONDS = 600.0
_invited: dict[str, float] = {}  # positive answers only, so a fresh invite works at once


# ----------------------------------------------------------------------------------------------- codes and links
def new_referral_code(length: int = 8) -> str:
    return "".join(secrets.choice(_ALPHABET) for _ in range(length))


def _signing_key() -> bytes:
    s = get_settings()
    return (s.early_access_token_secret.get_secret_value() or s.cron_secret.get_secret_value()).encode()


def link_token(purpose: Purpose, signup_id: uuid.UUID) -> str | None:
    key = _signing_key()
    if not key:
        return None
    mac = hmac.new(key, f"early-access:{purpose}:{signup_id}".encode(), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(mac[:24]).decode().rstrip("=")


def verify_link(purpose: Purpose, signup_id: uuid.UUID, token: str) -> bool:
    expected = link_token(purpose, signup_id)
    return expected is not None and hmac.compare_digest(expected.encode(), token.encode())


def link_url(purpose: Purpose, signup_id: uuid.UUID) -> str | None:
    token = link_token(purpose, signup_id)
    if token is None:
        return None
    s = get_settings()
    query = urlencode({"id": str(signup_id), "t": token})
    return f"{s.public_api_base_url.rstrip('/')}{s.api_prefix}/early-access/{purpose}?{query}"


# --------------------------------------------------------------------------------------------------- the form
async def submit(body: EarlyAccessCreate) -> EarlyAccessOut:
    now = datetime.now(UTC)
    async with service_session() as db:
        row = (await db.execute(
            select(EarlyAccessSignup).where(EarlyAccessSignup.email == body.email).with_for_update()
        )).scalar_one_or_none()
        referred_by = None
        if body.referred_by_code:
            found = await db.execute(
                select(EarlyAccessSignup.id).where(EarlyAccessSignup.referral_code == body.referred_by_code))
            referred_by = body.referred_by_code if found.first() else None
        if row is None:
            row = EarlyAccessSignup(
                email=body.email, name=body.name, college=body.college, grad_year=body.grad_year,
                main_goal=body.main_goal, target_month=body.target_month, open_to_call=body.open_to_call,
                is_adult=True, consent_contact=True, consent_text=body.consent_text, consent_at=now,
                utm_source=body.utm_source, utm_medium=body.utm_medium, utm_campaign=body.utm_campaign,
                utm_content=body.utm_content, referral_code=await _unused_code(db), referred_by_code=referred_by,
            )
            db.add(row)
        else:
            # Details can be corrected. Consent, the referral code and first-touch attribution stay as given.
            row.name, row.college, row.grad_year = body.name, body.college, body.grad_year
            row.main_goal, row.target_month, row.open_to_call = body.main_goal, body.target_month, body.open_to_call
            if referred_by and not row.referred_by_code and referred_by != row.referral_code:
                row.referred_by_code = referred_by
            if not any((row.utm_source, row.utm_medium, row.utm_campaign, row.utm_content)):
                row.utm_source, row.utm_medium = body.utm_source, body.utm_medium
                row.utm_campaign, row.utm_content = body.utm_campaign, body.utm_content
        await db.flush()
        signup_id, code, name, email = row.id, row.referral_code, row.name, row.email
        due = row.confirmed_at is None and (row.confirm_sent_at is None or now - row.confirm_sent_at >= RESEND_AFTER)

    # Sent after the commit, so the links in the email always find the row.
    sent = await _send_confirmation(signup_id, email, name) if due else False
    if sent:
        async with service_session() as db:
            await db.execute(update(EarlyAccessSignup).where(EarlyAccessSignup.id == signup_id)
                             .values(confirm_sent_at=now))
    return EarlyAccessOut(referral_code=code, confirmation_email_sent=sent)


async def _unused_code(db) -> str:  # type: ignore[no-untyped-def]
    for _ in range(5):
        code = new_referral_code()
        taken = await db.execute(select(EarlyAccessSignup.id).where(EarlyAccessSignup.referral_code == code))
        if taken.first() is None:
            return code
    return new_referral_code(12)


async def _send_confirmation(signup_id: uuid.UUID, email: str, name: str) -> bool:
    confirm, remove = link_url("confirm", signup_id), link_url("delete", signup_id)
    if not (email_enabled() and confirm and remove):
        return False
    try:
        await send_email(render_confirmation(email, name, confirm, remove))
        return True
    except EmailSendError as exc:
        log.warning("early-access confirmation email failed: %s", exc)
        return False


def render_confirmation(to: str, name: str, confirm_url: str, delete_url: str) -> Email:
    first = name.split()[0] if name.split() else ""
    hi = f"Hi {first}," if first else "Hi,"
    subject = "Confirm your place in StudyPilot early access"
    lines = (
        "Thanks for joining StudyPilot's early access. Confirm this is your email address, and we'll write when "
        "your group opens. We let students in a small group at a time, every two weeks.",
    )
    e = html.escape
    html_body = f"""<!doctype html><html><body style="margin:0;background:#faf9f6;padding:24px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background:#ffffff;
border:1px solid #e4e1d8;border-radius:20px"><tr><td style="padding:28px">
<p style="margin:0 0 20px;font:700 18px/22px Arial,sans-serif;letter-spacing:.06em;color:#111827">
STUDYPILOT</p>
<h1 style="margin:0 0 12px;font:700 24px/30px Arial,sans-serif;color:#111827">Confirm your email</h1>
<p style="margin:0 0 8px;font:400 16px/26px Arial,sans-serif;color:#111827">{e(hi)}</p>
<p style="margin:0 0 24px;font:400 16px/26px Arial,sans-serif;color:#111827">{e(lines[0])}</p>
<a href="{e(confirm_url)}" style="display:inline-block;background:#f2d36b;color:#1f1a05;text-decoration:none;
font:700 16px/20px Arial,sans-serif;padding:14px 24px;border-radius:999px">Confirm my email</a>
</td></tr></table>
<p style="max-width:480px;margin:16px auto 0;font:400 12px/18px Arial,sans-serif;color:#565c69">
You get this because someone entered this address in StudyPilot's early-access form. Not you, or changed your
mind? <a href="{e(delete_url)}" style="color:#565c69">Delete my details</a>.</p>
</td></tr></table></body></html>"""
    text_body = (f"{hi}\n\n{lines[0]}\n\nConfirm my email: {confirm_url}\n\n"
                 f"Not you, or changed your mind? Delete my details: {delete_url}\n")
    return Email(to=to, subject=subject, html=html_body, text=text_body)


# ------------------------------------------------------------------------------------------- confirm and delete
async def confirm(signup_id: uuid.UUID) -> bool:
    async with service_session() as db:
        row = await db.get(EarlyAccessSignup, signup_id, with_for_update=True)
        if row is None:
            return False
        row.confirmed_at = row.confirmed_at or datetime.now(UTC)
    return True


async def delete_signup(signup_id: uuid.UUID) -> None:
    async with service_session() as db:
        await db.execute(delete(EarlyAccessSignup).where(EarlyAccessSignup.id == signup_id))
    _invited.clear()  # a deleted row can't keep an invitation alive in this instance's cache


# ---------------------------------------------------------------------------------------------- invite gating
async def is_invited(email: str | None) -> bool:
    """True for FOUNDER_EMAILS and for addresses whose early-access row has invited_at set."""
    if not email:
        return False  # anonymous preview accounts have no address
    addr = email.strip().lower()
    if addr in get_settings().founder_email_set:
        return True
    seen = _invited.get(addr)
    if seen is not None and time.monotonic() - seen < _INVITED_TTL_SECONDS:
        return True
    async with service_session() as db:
        ok = (await db.execute(select(EarlyAccessSignup.id).where(
            EarlyAccessSignup.email == addr, EarlyAccessSignup.invited_at.is_not(None)))).first() is not None
    if ok:
        if len(_invited) > 50_000:
            _invited.clear()
        _invited[addr] = time.monotonic()
    return ok
