"""Daily study reminders.

A scheduler (GitHub Actions hourly, see .github/workflows/reminders.yml) calls `POST /api/v1/cron/reminders` with
`Authorization: Bearer $CRON_SECRET`. Each run looks at learners whose reminder is on and whose local time has
passed their reminder time today, and sends at most one reminder per learner per local day: an in-app
notification always, plus an email when an email provider is configured. Learners who already studied today are
skipped, so the reminder only reaches people who would otherwise break their streak.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import html
import logging
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from urllib.parse import urlencode
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import func, select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import service_session
from app.models import Flashcard, Goal, Notification, Profile, ReminderDelivery, RoadmapModule, RoadmapTopic
from app.modules.engagement.streaks import streak_info
from app.services.email import Email, EmailSendError, email_enabled, send_email

log = logging.getLogger("studypilot.reminders")

WEEKDAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
DEFAULT_TIME = time(19, 0)


# ------------------------------------------------------------------------------------------------ timing
def _parse_time(v: object) -> time:
    if isinstance(v, str):
        try:
            return time.fromisoformat(v)
        except ValueError:
            return DEFAULT_TIME
    return DEFAULT_TIME


def reminder_due(prefs: dict, tz_name: str, now: datetime, window_hours: int) -> date | None:
    """The learner's local date if a reminder is due at `now`, else None."""
    r = (prefs or {}).get("reminders") or {}
    if not r.get("enabled"):
        return None
    try:
        tz = ZoneInfo(tz_name)
    except (ZoneInfoNotFoundError, ValueError):
        tz = ZoneInfo("Asia/Kolkata")
    local = now.astimezone(tz)
    days = r.get("days") or list(WEEKDAYS)
    if WEEKDAYS[local.weekday()] not in days:
        return None
    at = datetime.combine(local.date(), _parse_time(r.get("time")), tz)
    if not (at <= local < at + timedelta(hours=window_hours)):
        return None
    return local.date()


# --------------------------------------------------------------------------------------------- unsubscribe
def unsubscribe_token(user_id: uuid.UUID) -> str:
    key = get_settings().cron_secret.get_secret_value().encode()
    mac = hmac.new(key, f"reminders-off:{user_id}".encode(), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(mac[:24]).decode().rstrip("=")


def verify_unsubscribe(user_id: uuid.UUID, token: str) -> bool:
    if not get_settings().cron_secret.get_secret_value():
        return False
    return hmac.compare_digest(unsubscribe_token(user_id), token)


def unsubscribe_url(user_id: uuid.UUID) -> str:
    s = get_settings()
    q = urlencode({"u": str(user_id), "t": unsubscribe_token(user_id)})
    return f"{s.public_api_base_url.rstrip('/')}{s.api_prefix}/reminders/unsubscribe?{q}"


# ---------------------------------------------------------------------------------------------- content
@dataclass(slots=True)
class ReminderContext:
    first_name: str | None
    streak_days: int
    minutes: int
    goal_title: str | None
    topic_title: str | None
    topic_id: uuid.UUID | None
    cards_due: int


def compose(ctx: ReminderContext) -> tuple[str, str]:
    """(title, body) for the notification and email subject line."""
    what = ctx.goal_title or "your goal"
    title = f"{ctx.minutes} min of {what} today?"
    if ctx.streak_days >= 2:
        title = f"Keep your {ctx.streak_days}-day streak: {title[0].lower()}{title[1:]}"
    if ctx.topic_title:
        body = f"Next up: {ctx.topic_title}."
    elif ctx.cards_due:
        body = "A few quick cards keep what you learned fresh."
    else:
        body = "A short session keeps your plan on track."
    if ctx.cards_due:
        body += f" {ctx.cards_due} review card{'s' if ctx.cards_due != 1 else ''} waiting."
    return title, body


def render_email(ctx: ReminderContext, to: str, user_id: uuid.UUID) -> Email:
    s = get_settings()
    title, body = compose(ctx)
    web = s.public_web_base_url.rstrip("/")
    cta_url = f"{web}/learn/{ctx.topic_id}" if ctx.topic_id else f"{web}/today"
    unsub = unsubscribe_url(user_id)
    hi = f"Hi {ctx.first_name}," if ctx.first_name else "Hi,"
    e = html.escape
    streak_html = (f'<p style="margin:0 0 16px;font:700 13px/18px Arial,sans-serif;letter-spacing:.04em;'
                   f'text-transform:uppercase;color:#1d4ed8">{ctx.streak_days}-day streak</p>'
                   if ctx.streak_days >= 2 else "")
    html_body = f"""<!doctype html><html><body style="margin:0;background:#faf9f6;padding:24px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background:#ffffff;
border:1px solid #e4e1d8;border-radius:20px"><tr><td style="padding:28px">
<p style="margin:0 0 20px;font:700 18px/22px Arial,sans-serif;letter-spacing:.06em;color:#111827">
&#9992;&#65039; STUDYPILOT</p>
{streak_html}
<h1 style="margin:0 0 12px;font:700 24px/30px Arial,sans-serif;color:#111827">{e(title)}</h1>
<p style="margin:0 0 8px;font:400 16px/26px Arial,sans-serif;color:#111827">{e(hi)}</p>
<p style="margin:0 0 24px;font:400 16px/26px Arial,sans-serif;color:#111827">{e(body)}</p>
<a href="{e(cta_url)}" style="display:inline-block;background:#f2d36b;color:#1f1a05;text-decoration:none;
font:700 16px/20px Arial,sans-serif;padding:14px 24px;border-radius:999px">Start studying</a>
</td></tr></table>
<p style="max-width:480px;margin:16px auto 0;font:400 12px/18px Arial,sans-serif;color:#565c69">
You get this because study reminders are on in StudyPilot. Change the time or days under Notifications, or
<a href="{e(unsub)}" style="color:#565c69">turn off reminder emails</a>.</p>
</td></tr></table></body></html>"""
    text_body = (f"{hi}\n\n{title}\n{body}\n\nStart studying: {cta_url}\n\n"
                 f"Turn off reminder emails: {unsub}\n")
    return Email(to=to, subject=title, html=html_body, text=text_body,
                 headers={"List-Unsubscribe": f"<{unsub}>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"})


async def _context(db: AsyncSession, p: Profile, now: datetime, today: date) -> tuple[ReminderContext, bool]:
    streak = await streak_info(db, p.id, p.timezone, today, now)
    goal = (await db.execute(select(Goal).where(Goal.user_id == p.id, Goal.status == "active")
                             .order_by(Goal.updated_at.desc()).limit(1))).scalar_one_or_none()
    topic = None
    if goal and goal.active_roadmap_id:
        topic = (await db.execute(
            select(RoadmapTopic).join(RoadmapModule, RoadmapModule.id == RoadmapTopic.module_id)
            .where(RoadmapTopic.roadmap_id == goal.active_roadmap_id, RoadmapTopic.user_id == p.id,
                   RoadmapTopic.status.in_(("active", "upcoming")))
            .order_by(RoadmapTopic.status != "active", RoadmapModule.position, RoadmapTopic.position).limit(1)
        )).scalar_one_or_none()
    cards_due = (await db.execute(select(func.count()).select_from(Flashcard).where(
        Flashcard.user_id == p.id, Flashcard.suspended.is_(False), Flashcard.due_at <= now))).scalar_one()
    daily = (goal.daily_minutes if goal else None) or p.daily_minutes or 10
    minutes = min(daily, topic.estimated_minutes) if topic and topic.estimated_minutes else daily
    name = (p.display_name or "").split(" ")[0] or None
    return ReminderContext(first_name=name, streak_days=streak.current, minutes=max(5, minutes),
                           goal_title=goal.title if goal else None, topic_title=topic.title if topic else None,
                           topic_id=topic.id if topic else None, cards_due=cards_due), streak.studied_today


# -------------------------------------------------------------------------------------------------- run
async def run_reminders(now: datetime | None = None) -> dict[str, int]:
    s = get_settings()
    now = now or datetime.now(UTC)
    counts = {"considered": 0, "sent_email": 0, "sent_in_app": 0, "skipped": 0, "failed": 0}
    async with service_session() as db:
        profiles = (await db.execute(
            select(Profile).where(text("(profiles.preferences -> 'reminders' ->> 'enabled') = 'true'"))
            .order_by(Profile.id)
        )).scalars().all()
        due = [(p, d) for p in profiles if (d := reminder_due(p.preferences, p.timezone, now,
                                                                s.reminder_window_hours))]
        if due:
            done = set((await db.execute(select(ReminderDelivery.user_id, ReminderDelivery.local_date).where(
                ReminderDelivery.user_id.in_([p.id for p, _ in due]),
                ReminderDelivery.local_date >= (now - timedelta(days=2)).date()))).all())
            due = [(p, d) for p, d in due if (p.id, d) not in done]
    use_email = email_enabled(s)
    for p, local_date in due[: s.reminder_batch_limit]:
        counts["considered"] += 1
        email: Email | None = None
        async with service_session() as db:
            ctx, studied = await _context(db, p, now, local_date)
            channel = "email" if use_email and p.email else "in_app"
            status, detail = ("skipped", "already studied today") if studied else ("sent", None)
            claimed = (await db.execute(insert(ReminderDelivery).values(
                user_id=p.id, local_date=local_date, status=status, channel=channel, detail=detail,
            ).on_conflict_do_nothing().returning(ReminderDelivery.user_id))).scalar_one_or_none()
            if claimed is None:  # a concurrent run got there first
                continue
            if studied:
                counts["skipped"] += 1
                continue
            title, body = compose(ctx)
            db.add(Notification(user_id=p.id, kind="reminder", title=title, body=body,
                                data={"topic_id": str(ctx.topic_id)} if ctx.topic_id else {}))
            if channel == "email":
                email = render_email(ctx, p.email, p.id)  # type: ignore[arg-type]
        if email is None:
            counts["sent_in_app"] += 1
            continue
        try:
            await send_email(email)
            counts["sent_email"] += 1
        except EmailSendError as exc:
            counts["failed"] += 1
            log.warning("reminder email failed for %s: %s", p.id, exc)
            async with service_session() as db:
                await db.execute(update(ReminderDelivery).where(
                    ReminderDelivery.user_id == p.id, ReminderDelivery.local_date == local_date
                ).values(status="failed", detail=str(exc)[:500]))
    log.info("reminder run: %s", counts)
    return counts


async def disable_reminders(user_id: uuid.UUID) -> bool:
    async with service_session() as db:
        p = (await db.execute(select(Profile).where(Profile.id == user_id).with_for_update())).scalar_one_or_none()
        if p is None:
            return False
        prefs = dict(p.preferences or {})
        prefs["reminders"] = {**(prefs.get("reminders") or {}), "enabled": False}
        p.preferences = prefs
    return True
