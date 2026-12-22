"""Pre-launch early access: the interest form, a double opt-in email, self-service deletion and invite gating.

Students fill in the form on the website (POST /api/v1/early-access). Each email address gets one row; sending the
form again corrects the details but never the consent record or the first attribution. A confirmation email (when
an email provider and a signing secret are set) carries two links, both signed with HMAC so no token is stored:
confirm the address, or delete the row. Both open a page with a button, because mail scanners open links and
that must not confirm or delete anything.

With INVITE_ONLY=1, `is_invited` decides who may use the app: addresses whose row has invited_at set, plus
FOUNDER_EMAILS. The founder invites a cohort by setting invited_at (see migrations/sql/0005_early_access.sql), or
AUTO_INVITE_LIMIT invites each new signup until that many are in. Every invited address gets one "you're in"
email (`send_invite_emails`, run by the hourly cron and right after an auto-invite) with the feedback form and the
founder's contact; a blind copy goes to INVITE_COPY_TO.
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

from sqlalchemy import delete, func, select, text, update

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
        await _auto_invite(db, row, now)
        invited = row.invited_at is not None
        signup_id, code, name, email = row.id, row.referral_code, row.name, row.email
        due = row.confirmed_at is None and (row.confirm_sent_at is None or now - row.confirm_sent_at >= RESEND_AFTER)

    # Sent after the commit, so the links in the email always find the row.
    if invited:
        # The invite email stands in for the confirmation: it carries the same delete link. It goes out once, so an
        # invited student who sends the form again gets no second email, only the "you're in" screen.
        await send_invite_emails(only_id=signup_id)
        return EarlyAccessOut(referral_code=code, confirmation_email_sent=False, invited=True)
    sent = await _send_confirmation(signup_id, email, name) if due else False
    if sent:
        async with service_session() as db:
            await db.execute(update(EarlyAccessSignup).where(EarlyAccessSignup.id == signup_id)
                             .values(confirm_sent_at=now))
    return EarlyAccessOut(referral_code=code, confirmation_email_sent=sent, invited=False)


async def _auto_invite(db, row: EarlyAccessSignup, now: datetime) -> bool:  # type: ignore[no-untyped-def]
    """Invites the row when AUTO_INVITE_LIMIT is on and fewer than that many addresses are invited."""
    limit = get_settings().auto_invite_limit
    if limit <= 0 or row.invited_at is not None:
        return False
    # Serialises concurrent signups so two can't both take the last slot.
    await db.execute(text("select pg_advisory_xact_lock(hashtext('early_access_auto_invite'))"))
    invited = (await db.execute(select(func.count()).select_from(EarlyAccessSignup)
                                .where(EarlyAccessSignup.invited_at.is_not(None)))).scalar_one()
    if invited >= limit:
        return False
    row.invited_at, row.cohort = now, row.cohort or 1
    return True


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


# ------------------------------------------------------------------------------------------------ invite emails
async def send_invite_emails(limit: int = 50, only_id: uuid.UUID | None = None) -> dict[str, int]:
    """Emails each invited address that hasn't had its invite email yet, oldest invite first. Idempotent: a row
    is marked as soon as its email is accepted by the provider."""
    counts = {"considered": 0, "sent": 0, "failed": 0}
    if not email_enabled():
        return counts
    s = get_settings()
    async with service_session() as db:
        q = (select(EarlyAccessSignup.id, EarlyAccessSignup.email, EarlyAccessSignup.name)
             .where(EarlyAccessSignup.invited_at.is_not(None), EarlyAccessSignup.invite_email_sent_at.is_(None))
             .order_by(EarlyAccessSignup.invited_at).limit(limit))
        if only_id is not None:
            q = q.where(EarlyAccessSignup.id == only_id)
        due = (await db.execute(q)).all()
    for signup_id, email, name in due:
        counts["considered"] += 1
        msg = render_invite(email, name, app_url=s.public_web_base_url.rstrip("/") + "/sign-in?mode=signup",
                            feedback_url=s.feedback_form_url, contact=s.founder_contact_email,
                            delete_url=link_url("delete", signup_id))
        msg.bcc = [c for c in s.invite_copy_set if c != email.lower()]
        try:
            await send_email(msg)
        except EmailSendError as exc:
            counts["failed"] += 1
            log.warning("early-access invite email failed: %s", exc)
            continue
        async with service_session() as db:
            await db.execute(update(EarlyAccessSignup).where(EarlyAccessSignup.id == signup_id)
                             .values(invite_email_sent_at=datetime.now(UTC)))
        counts["sent"] += 1
    return counts


def render_invite(to: str, name: str, *, app_url: str, feedback_url: str = "", contact: str = "",
                  delete_url: str | None = None) -> Email:
    first = name.split()[0] if name.split() else ""
    hi = f"Hi {first}," if first else "Hi,"
    e = html.escape
    p = 'style="margin:0 0 16px;font:400 16px/26px Arial,sans-serif;color:#111827"'
    intro = ("You're in. Your StudyPilot early-access invite is ready: create your account with this email address "
             "and StudyPilot will build your day-by-day study plan.")
    paras_html = [f"<p {p}>{e(hi)}</p>", f"<p {p}>{e(intro)}</p>",
                  f'<p style="margin:0 0 24px"><a href="{e(app_url)}" style="display:inline-block;background:#f2d36b;'
                  f'color:#1f1a05;text-decoration:none;font:700 16px/20px Arial,sans-serif;padding:14px 24px;'
                  f'border-radius:999px">Create your account</a></p>']
    paras_text = [hi, intro, f"Create your account: {app_url}"]
    if feedback_url:
        line = "You're one of our first students, so your feedback shapes what we build next. It takes 2 minutes:"
        paras_html.append(f'<p {p}>{e(line)} <a href="{e(feedback_url)}" style="color:#1d4ed8">Share feedback</a></p>')
        paras_text.append(f"{line} {feedback_url}")
    if contact:
        line = "Stuck, or have an idea? Write to me directly at"
        paras_html.append(f'<p {p}>{e(line)} <a href="mailto:{e(contact)}" style="color:#1d4ed8">{e(contact)}</a>.</p>')
        paras_text.append(f"{line} {contact}.")
    footer_html = footer_text = ""
    if delete_url:
        footer_html = (f'<p style="max-width:480px;margin:16px auto 0;font:400 12px/18px Arial,sans-serif;'
                       f'color:#565c69">You get this because you joined StudyPilot\'s early-access list. '
                       f'<a href="{e(delete_url)}" style="color:#565c69">Delete my details</a>.</p>')
        footer_text = ("\n\nYou get this because you joined StudyPilot's early-access list. "
                       f"Delete my details: {delete_url}")
    html_body = f"""<!doctype html><html><body style="margin:0;background:#faf9f6;padding:24px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background:#ffffff;
border:1px solid #e4e1d8;border-radius:20px"><tr><td style="padding:28px">
<p style="margin:0 0 20px;font:700 18px/22px Arial,sans-serif;letter-spacing:.06em;color:#111827">
STUDYPILOT</p>
<h1 style="margin:0 0 12px;font:700 24px/30px Arial,sans-serif;color:#111827">You're in</h1>
{"".join(paras_html)}
</td></tr></table>{footer_html}
</td></tr></table></body></html>"""
    return Email(to=to, subject="You're in: your StudyPilot early access is ready", html=html_body,
                 text="\n\n".join(paras_text) + footer_text + "\n")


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
