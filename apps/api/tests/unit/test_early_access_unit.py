"""Early-access form validation, signed links and the confirmation email (no database needed)."""

from __future__ import annotations

import uuid
from datetime import date

import pytest
from pydantic import ValidationError

from app.core.config import get_settings
from app.modules.early_access import service
from app.schemas.early_access import EarlyAccessCreate


def _body(**over) -> dict:
    body = {"email": " Priya@Example.COM ", "name": "Priya", "college": "KIIT", "grad_year": 2027,
            "main_goal": "placements", "is_adult": True, "consent_contact": True, "consent_text": "Email me."}
    body.update(over)
    return body


def test_form_normalises_fields():
    f = EarlyAccessCreate(**_body(utm_source="  " + "x" * 150, utm_medium=12, referred_by_code=" ab3def9k ",
                                  target_month="2027-03-19"))
    assert f.email == "priya@example.com"
    assert f.utm_source == "x" * 100 and f.utm_medium is None
    assert f.referred_by_code == "AB3DEF9K"
    assert f.target_month == date(2027, 3, 1)
    assert EarlyAccessCreate(**_body(referred_by_code="nope!")).referred_by_code is None


def test_college_and_year_are_optional():
    body = _body()
    del body["college"], body["grad_year"]
    f = EarlyAccessCreate(**body)
    assert f.college is None and f.grad_year is None
    assert EarlyAccessCreate(**_body(college="  ")).college is None


@pytest.mark.parametrize("over", [{"is_adult": False}, {"consent_contact": False}, {"email": "a@b"},
                                  {"name": ""}, {"main_goal": "x"}, {"extra": 1}])
def test_form_rejects(over):
    with pytest.raises(ValidationError):
        EarlyAccessCreate(**_body(**over))


def test_links_are_signed_per_purpose(monkeypatch):
    settings = get_settings()
    sid = uuid.uuid4()
    monkeypatch.setattr(settings, "early_access_token_secret", type(settings.early_access_token_secret)(""))
    monkeypatch.setattr(settings, "cron_secret", type(settings.cron_secret)(""))
    assert service.link_token("confirm", sid) is None and service.link_url("confirm", sid) is None
    assert service.verify_link("confirm", sid, "anything") is False

    monkeypatch.setattr(settings, "cron_secret", type(settings.cron_secret)("fallback-secret"))
    t = service.link_token("confirm", sid)
    assert t and service.verify_link("confirm", sid, t)
    assert not service.verify_link("delete", sid, t)
    assert not service.verify_link("confirm", uuid.uuid4(), t)
    url = service.link_url("delete", sid)
    assert url and f"{settings.api_prefix}/early-access/delete?id={sid}&t=" in url


def test_referral_codes_avoid_lookalike_characters():
    codes = {service.new_referral_code() for _ in range(200)}
    assert len(codes) == 200
    assert all(len(c) == 8 and not set(c) & set("01IO") for c in codes)


def test_confirmation_email_escapes_and_links():
    msg = service.render_confirmation("a@b.in", "<Priya> S", "https://api/c?id=1&t=2", "https://api/d?id=1&t=3")
    assert msg.subject.startswith("Confirm your place")
    assert "&lt;Priya&gt;" in msg.html and "<Priya>" not in msg.html
    assert "https://api/c?id=1&amp;t=2" in msg.html
    assert "Delete my details: https://api/d?id=1&t=3" in msg.text


async def test_anonymous_accounts_are_never_invited():
    assert await service.is_invited(None) is False
    assert await service.is_invited("") is False
