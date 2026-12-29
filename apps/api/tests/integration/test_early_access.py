"""The pre-launch early-access form, its confirmation email and links, and invite gating."""

from __future__ import annotations

import re
import uuid

import pytest
from sqlalchemy import select

from app.core.config import get_settings
from app.core.database import service_session
from app.models import EarlyAccessSignup
from app.modules.early_access import service

pytestmark = pytest.mark.db


def _form(email: str, **over) -> dict:
    body = {
        "email": email, "name": "Priya Sharma", "college": "KIIT University", "grad_year": 2027,
        "main_goal": "placements", "target_month": "2027-03-15", "open_to_call": True, "is_adult": True,
        "consent_contact": True, "consent_text": "Email me about StudyPilot early access.",
        "utm_source": "linkedin", "utm_campaign": "w1", "utm_content": "p1",
    }
    body.update(over)
    return body


def _ip() -> dict:
    return {"x-forwarded-for": f"10.{uuid.uuid4().int % 250}.{uuid.uuid4().int % 250}.{uuid.uuid4().int % 250}"}


async def _row(email: str) -> EarlyAccessSignup | None:
    async with service_session() as db:
        stmt = select(EarlyAccessSignup).where(EarlyAccessSignup.email == email)
        return (await db.execute(stmt)).scalar_one_or_none()


@pytest.fixture(autouse=True)
def _clear_invite_cache():
    service._invited.clear()
    yield
    service._invited.clear()


async def test_join_then_correct_details(client):
    email = f"{uuid.uuid4().hex[:8]}@Example.com"
    r = await client.post("/api/v1/early-access", json=_form(email), headers=_ip())
    assert r.status_code == 201, r.text
    first = r.json()
    assert re.fullmatch(r"[A-Z2-9]{8}", first["referral_code"])
    assert first["confirmation_email_sent"] is False  # no email provider in tests

    row = await _row(email.lower())
    assert row is not None and row.main_goal == "placements" and row.target_month.day == 1
    assert row.utm_source == "linkedin" and row.consent_text.startswith("Email me")
    consent_at = row.consent_at

    # Sending the form again corrects details; consent and first-touch attribution stay as they were.
    r = await client.post("/api/v1/early-access", json=_form(email, name="Priya S", main_goal="semester_exams",
                                                               utm_source="instagram", consent_text="changed"),
                          headers=_ip())
    assert r.status_code == 201, r.text
    assert r.json()["referral_code"] == first["referral_code"]
    row = await _row(email.lower())
    assert row.name == "Priya S" and row.main_goal == "semester_exams"
    assert row.utm_source == "linkedin" and row.consent_text.startswith("Email me") and row.consent_at == consent_at


@pytest.mark.parametrize("over", [
    {"is_adult": False}, {"consent_contact": False}, {"email": "not-an-email"}, {"main_goal": "fun"},
    {"grad_year": 1800}, {"user_id": str(uuid.uuid4())},
])
async def test_rejects_invalid_forms(client, over):
    body = {**_form(f"{uuid.uuid4().hex[:8]}@example.com"), **over}
    r = await client.post("/api/v1/early-access", json=body, headers=_ip())
    assert r.status_code == 422, r.text
    assert r.json()["error"]["code"] == "VALIDATION_FAILED"


async def test_joins_without_a_college(client):
    email = f"{uuid.uuid4().hex[:8]}@example.com"
    r = await client.post("/api/v1/early-access", json=_form(email, college=None, grad_year=None), headers=_ip())
    assert r.status_code == 201, r.text
    row = await _row(email)
    assert row is not None and row.college is None and row.grad_year is None


async def test_spam_trap_stores_nothing(client):
    email = f"{uuid.uuid4().hex[:8]}@example.com"
    r = await client.post("/api/v1/early-access", json=_form(email, website="http://spam.example"), headers=_ip())
    assert r.status_code == 201
    assert await _row(email) is None


async def test_referral_code_is_recorded_only_when_real(client):
    a = f"{uuid.uuid4().hex[:8]}@example.com"
    code = (await client.post("/api/v1/early-access", json=_form(a), headers=_ip())).json()["referral_code"]
    b = f"{uuid.uuid4().hex[:8]}@example.com"
    await client.post("/api/v1/early-access", json=_form(b, referred_by_code=code.lower()), headers=_ip())
    assert (await _row(b)).referred_by_code == code
    c = f"{uuid.uuid4().hex[:8]}@example.com"
    await client.post("/api/v1/early-access", json=_form(c, referred_by_code="ZZZZZZZZ"), headers=_ip())
    assert (await _row(c)).referred_by_code is None


async def test_rate_limited_per_ip(client, monkeypatch):
    monkeypatch.setattr(get_settings(), "early_access_rate_limit_per_minute", 2)
    ip = _ip()
    codes = [(await client.post("/api/v1/early-access", json=_form(f"{uuid.uuid4().hex[:8]}@example.com"),
                                headers=ip)).status_code for _ in range(3)]
    assert codes == [201, 201, 429]


async def test_confirmation_email_confirm_and_delete(client, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "early_access_token_secret", type(settings.early_access_token_secret)("k" * 32))
    sent = []

    async def fake_send(msg):
        sent.append(msg)
        return "id"

    monkeypatch.setattr(service, "send_email", fake_send)
    monkeypatch.setattr(service, "email_enabled", lambda s=None: True)

    email = f"{uuid.uuid4().hex[:8]}@example.com"
    r = await client.post("/api/v1/early-access", json=_form(email), headers=_ip())
    assert r.json()["confirmation_email_sent"] is True
    assert len(sent) == 1 and sent[0].to == email and "Hi Priya," in sent[0].text
    # Within the hour a resubmit doesn't send a second email.
    r = await client.post("/api/v1/early-access", json=_form(email), headers=_ip())
    assert r.json()["confirmation_email_sent"] is False and len(sent) == 1

    links = re.findall(r"https?://\S+/early-access/(confirm|delete)\?(\S+)", sent[0].text)
    query = dict(links)
    assert set(query) == {"confirm", "delete"}

    # GET only shows a button; POST confirms.
    page = await client.get(f"/api/v1/early-access/confirm?{query['confirm']}")
    assert page.status_code == 200 and "Confirm my email" in page.text
    assert (await _row(email)).confirmed_at is None
    done = await client.post(f"/api/v1/early-access/confirm?{query['confirm']}")
    assert "on the list" in done.text
    assert (await _row(email)).confirmed_at is not None

    # A link signed for "confirm" can't delete, and a tampered token is refused.
    bad = await client.post(f"/api/v1/early-access/delete?{query['confirm']}")
    assert "Link not valid" in bad.text and await _row(email) is not None
    page = await client.get(f"/api/v1/early-access/delete?{query['delete']}")
    assert "Delete my details" in page.text
    gone = await client.post(f"/api/v1/early-access/delete?{query['delete']}")
    assert "Details deleted" in gone.text
    assert await _row(email) is None


async def test_invite_only_gate(make_user, client, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "invite_only", True)
    u = make_user()
    email = f"{u.id.hex[:8]}@example.com"  # the address in the test JWT

    r = await u.get("/api/v1/users/me")
    assert r.status_code == 403 and r.json()["error"]["code"] == "INVITE_REQUIRED"

    # On the list but not invited yet: still out.
    await client.post("/api/v1/early-access", json=_form(email), headers=_ip())
    assert (await u.get("/api/v1/users/me")).status_code == 403

    async with service_session() as db:
        row = (await db.execute(select(EarlyAccessSignup).where(EarlyAccessSignup.email == email))).scalar_one()
        row.invited_at, row.cohort = row.created_at, 1
    assert (await u.get("/api/v1/users/me")).status_code == 200

    founder = make_user()
    assert (await founder.get("/api/v1/users/me")).status_code == 403
    monkeypatch.setattr(settings, "founder_emails", f" other@x.in, {founder.id.hex[:8]}@EXAMPLE.com ")
    assert (await founder.get("/api/v1/users/me")).status_code == 200

    # Off again: everyone signed in gets through.
    monkeypatch.setattr(settings, "invite_only", False)
    assert (await make_user().get("/api/v1/users/me")).status_code == 200


async def test_invite_emails_sent_once_with_copy(client, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "early_access_token_secret", type(settings.early_access_token_secret)("k" * 32))
    monkeypatch.setattr(settings, "feedback_form_url", "https://forms.example/fb")
    monkeypatch.setattr(settings, "founder_contact_email", "founder@example.in")
    monkeypatch.setattr(settings, "invite_copy_to", "copy@example.in")
    monkeypatch.setattr(settings, "auto_invite_limit", 0)  # invite by hand below
    sent = []

    async def fake_send(msg):
        sent.append(msg)
        return "id"

    monkeypatch.setattr(service, "send_email", fake_send)
    monkeypatch.setattr(service, "email_enabled", lambda s=None: True)

    email = f"{uuid.uuid4().hex[:8]}@example.com"
    await client.post("/api/v1/early-access", json=_form(email), headers=_ip())
    sent.clear()  # the confirmation email
    async with service_session() as db:
        row = (await db.execute(select(EarlyAccessSignup).where(EarlyAccessSignup.email == email))).scalar_one()
        row.invited_at, row.cohort = row.created_at, 1

    await service.send_invite_emails()
    mine = [m for m in sent if m.to == email]
    assert len(mine) == 1
    msg = mine[0]
    assert msg.bcc == ["copy@example.in"]
    assert "https://forms.example/fb" in msg.text and "founder@example.in" in msg.text
    assert "/sign-in?mode=signup" in msg.text and "/sign-in?mode=signup" in msg.html and "Hi Priya," in msg.text
    assert (await _row(email)).invite_email_sent_at is not None

    # A second run doesn't send it again.
    sent.clear()
    await service.send_invite_emails()
    assert not [m for m in sent if m.to == email]


async def test_auto_invite_until_limit(client, monkeypatch):
    settings = get_settings()
    sent = []

    async def fake_send(msg):
        sent.append(msg)
        return "id"

    monkeypatch.setattr(service, "send_email", fake_send)
    monkeypatch.setattr(service, "email_enabled", lambda s=None: True)
    async with service_session() as db:
        from sqlalchemy import func as f
        already = (await db.execute(select(f.count()).select_from(EarlyAccessSignup)
                                    .where(EarlyAccessSignup.invited_at.is_not(None)))).scalar_one()
    monkeypatch.setattr(settings, "auto_invite_limit", already + 1)

    first, second = (f"{uuid.uuid4().hex[:8]}@example.com" for _ in range(2))
    r1 = await client.post("/api/v1/early-access", json=_form(first), headers=_ip())
    r2 = await client.post("/api/v1/early-access", json=_form(second), headers=_ip())
    assert r1.json()["invited"] is True and r2.json()["invited"] is False
    a, b = await _row(first), await _row(second)
    assert a.invited_at is not None and a.invite_email_sent_at is not None
    assert b.invited_at is None
    assert [m.subject for m in sent if m.to == first] == ["You're in: your StudyPilot early access is ready"]

    # Sending the form again still says they're in, and sends no second email.
    sent.clear()
    again = await client.post("/api/v1/early-access", json=_form(first), headers=_ip())
    assert again.json()["invited"] is True and not [m for m in sent if m.to == first]
