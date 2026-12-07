"""Transactional email. Providers: Resend (HTTP API) or plain SMTP. Both are free at StudyPilot's scale:
Resend's free plan sends 100 emails a day, and a Gmail account with an app password about 500."""

from __future__ import annotations

import asyncio
import logging
import smtplib
import ssl
from dataclasses import dataclass, field
from email.message import EmailMessage
from email.utils import make_msgid

import httpx

from app.core.config import Settings, get_settings

log = logging.getLogger("studypilot.email")


class EmailNotConfigured(RuntimeError):
    pass


class EmailSendError(RuntimeError):
    pass


@dataclass(slots=True)
class Email:
    to: str
    subject: str
    html: str
    text: str
    headers: dict[str, str] = field(default_factory=dict)
    bcc: list[str] = field(default_factory=list)


def email_enabled(settings: Settings | None = None) -> bool:
    s = settings or get_settings()
    if s.email_provider == "resend":
        return bool(s.resend_api_key.get_secret_value())
    if s.email_provider == "smtp":
        return bool(s.smtp_host)
    return False


async def _send_resend(msg: Email, s: Settings) -> str:
    body: dict = {"from": s.email_from, "to": [msg.to], "subject": msg.subject, "html": msg.html,
                  "text": msg.text, "headers": msg.headers}
    if msg.bcc:
        body["bcc"] = msg.bcc
    if s.email_reply_to:
        body["reply_to"] = s.email_reply_to
    async with httpx.AsyncClient(timeout=15) as client:
        r = await client.post("https://api.resend.com/emails", json=body,
                              headers={"Authorization": f"Bearer {s.resend_api_key.get_secret_value()}"})
    if r.status_code >= 400:
        # Resend error bodies are {"name": ..., "message": ...}; never echo the request (it has the address).
        try:
            detail = r.json().get("message", "")[:200]
        except ValueError:
            detail = ""
        raise EmailSendError(f"resend {r.status_code}: {detail}")
    return str(r.json().get("id", ""))


def _send_smtp_sync(msg: Email, s: Settings) -> str:
    m = EmailMessage()
    m["From"] = s.email_from
    m["To"] = msg.to
    m["Subject"] = msg.subject
    if msg.bcc:
        m["Bcc"] = ", ".join(msg.bcc)  # send_message delivers to these and strips the header
    if s.email_reply_to:
        m["Reply-To"] = s.email_reply_to
    mid = make_msgid(domain="studypilot")
    m["Message-ID"] = mid
    for k, v in msg.headers.items():
        m[k] = v
    m.set_content(msg.text)
    m.add_alternative(msg.html, subtype="html")
    ctx = ssl.create_default_context()
    host, port = s.smtp_host.strip(), s.smtp_port
    stage = ["connect"]
    try:
        if port == 465:
            with smtplib.SMTP_SSL(host, port, timeout=20, context=ctx) as srv:
                _login_and_send(srv, m, s, stage)
        else:
            with smtplib.SMTP(host, port, timeout=20) as srv:
                stage[0] = "starttls"
                srv.starttls(context=ctx)
                _login_and_send(srv, m, s, stage)
    except (smtplib.SMTPException, OSError) as exc:
        # Host, port and stage are not secret and make a misconfiguration obvious in the logs.
        detail = str(exc).replace(s.smtp_password.get_secret_value() or "\0", "***")[:200]
        raise EmailSendError(f"smtp {host}:{port} at {stage[0]}: {type(exc).__name__}: {detail}") from exc
    return mid


def _login_and_send(srv: smtplib.SMTP, m: EmailMessage, s: Settings, stage: list[str]) -> None:
    user = s.smtp_username.strip()
    if user:
        stage[0] = "login"
        srv.login(user, s.smtp_password.get_secret_value())
    stage[0] = "send"
    srv.send_message(m)


async def send_email(msg: Email) -> str:
    s = get_settings()
    if not email_enabled(s):
        raise EmailNotConfigured("No email provider is configured.")
    if s.email_provider == "resend":
        return await _send_resend(msg, s)
    return await asyncio.to_thread(_send_smtp_sync, msg, s)
