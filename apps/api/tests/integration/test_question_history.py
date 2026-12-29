"""Saved AI questions live in a separate database without row-level security or cascades, so ownership, account
deletion, export and outages are all checked here."""

import asyncio
import json

import asyncpg
import pytest
from pydantic import SecretStr

from app.core.config import Settings, get_settings
from tests.conftest import HISTORY_DB, drain_jobs

pytestmark = pytest.mark.db
URL = "/api/v1/ai/history"
NOTES = "Photosynthesis happens in chloroplasts. Chlorophyll absorbs light energy to make glucose. " * 5


async def _ask(u, question, **kw):
    r = await u.post("/api/v1/ai/ask", json={"question": question, **kw})
    assert r.status_code == 200, r.text
    return r.json()


def _break_history(monkeypatch):
    monkeypatch.setattr(get_settings(), "history_database_url",
                        SecretStr("postgresql://postgres:postgres@localhost:1/nowhere"))


async def _stored(user_id) -> int:
    conn = await asyncpg.connect(HISTORY_DB.replace("+asyncpg", ""))
    try:
        return await conn.fetchval("select count(*) from ai_questions where user_id = $1", user_id)
    finally:
        await conn.close()


async def test_question_is_saved_and_reopens_with_its_sources(make_user):
    u = make_user()
    doc = (await u.post("/api/v1/documents/text", json={"title": "Biology notes", "text": NOTES})).json()["document"]
    await drain_jobs()
    out = await _ask(u, "What does chlorophyll absorb?", document_ids=[doc["id"]], section="Light reactions")
    assert out["history_id"] and out["citations"]

    page = (await u.get(URL)).json()
    assert page["enabled"] is True and page["next_cursor"] is None
    [item] = page["items"]
    assert item["question"] == "What does chlorophyll absorb?"  # as typed, without the section hint
    assert item["section"] == "Light reactions" and item["sources"] == ["Biology notes"]

    full = (await u.get(f"{URL}/{out['history_id']}")).json()
    assert full["answer"]["answer"] == out["answer"] and full["answer"]["citations"] == out["citations"]
    assert full["answer"]["history_id"] == out["history_id"]


async def test_search_by_words_and_by_meaning(make_user):
    u = make_user()
    for q in ("How do plants turn light into energy", "What is 100% of a_b?", "Who wrote the constitution"):
        await _ask(u, q)

    async def search(q):
        r = (await u.get(URL, params={"q": q})).json()
        return [i["question"] for i in r["items"]], [i["question"] for i in r["related"]]

    assert (await search("PLANTS energy"))[0] == ["How do plants turn light into energy"]
    # One word differs, so it isn't a word match, but it's close enough to be suggested.
    items, related = await search("how do plants turn sunshine into energy")
    assert items == [] and related == ["How do plants turn light into energy"]
    assert (await search("100%"))[0] == ["What is 100% of a_b?"]  # wildcards are plain characters
    assert (await search("aXb"))[0] == []


async def test_paging_and_deleting(make_user):
    u = make_user()
    ids = [(await _ask(u, f"Question number {i}"))["history_id"] for i in range(5)]
    first = (await u.get(URL, params={"limit": 3})).json()
    second = (await u.get(URL, params={"limit": 3, "cursor": first["next_cursor"]})).json()
    assert [i["id"] for i in first["items"] + second["items"]] == ids[::-1] and second["next_cursor"] is None

    assert (await u.delete(f"{URL}/{ids[0]}")).status_code == 204
    assert (await u.get(f"{URL}/{ids[0]}")).status_code == 404
    assert (await u.delete(f"{URL}/{ids[0]}")).status_code == 404
    assert (await u.delete(URL)).status_code == 204
    assert (await u.get(URL)).json()["items"] == []


async def test_other_learners_cannot_see_search_or_delete_it(make_user):
    owner, attacker = make_user(), make_user()
    hid = (await _ask(owner, "My private exam worry about thermodynamics"))["history_id"]
    assert (await attacker.get(f"{URL}/{hid}")).status_code == 404
    assert (await attacker.delete(f"{URL}/{hid}")).status_code == 404
    r = (await attacker.get(URL, params={"q": "private exam worry about thermodynamics"})).json()
    assert r["items"] == [] and r["related"] == []
    assert (await attacker.delete(URL)).status_code == 204
    assert (await owner.get(f"{URL}/{hid}")).status_code == 200


async def test_export_includes_questions_and_account_deletion_removes_them(make_user):
    from app.services.storage import get_storage

    u, other = make_user(), make_user()
    await _ask(u, "What is entropy?")
    await _ask(other, "What is enthalpy?")
    e = (await u.post("/api/v1/exports", json={"export_type": "data_export", "format": "json"})).json()
    await drain_jobs()
    done = (await u.get(f"/api/v1/exports/{e['id']}")).json()
    assert done["status"] == "completed"
    data = json.loads(await get_storage().download(
        get_settings().storage_bucket_exports, f"{u.id}/{e['id']}/{done['filename']}"))
    assert [q["question"] for q in data["ai_questions"]] == ["What is entropy?"]

    assert (await u.delete("/api/v1/users/me")).status_code == 200
    assert await _stored(u.id) == 0 and await _stored(other.id) == 1


async def test_answer_finishing_during_account_deletion_is_not_left_behind(make_user, monkeypatch):
    from app.modules.history import store

    u = make_user()
    await _ask(u, "Asked earlier")
    saving, real_save = asyncio.Event(), store.save

    async def slow_save(*args, **kw):
        saving.set()
        await asyncio.sleep(0.5)  # long enough for the deletion to reach its own delete, if nothing made it wait
        return await real_save(*args, **kw)

    monkeypatch.setattr(store, "save", slow_save)
    ask = asyncio.create_task(_ask(u, "Asked while deleting"))
    await asyncio.wait_for(saving.wait(), 10)
    assert (await u.delete("/api/v1/users/me")).status_code == 200
    await ask
    assert await _stored(u.id) == 0


async def test_outage_keeps_answers_working_and_never_half_deletes(make_user, monkeypatch):
    u = make_user()
    await _ask(u, "Saved before the outage")
    with monkeypatch.context() as m:
        _break_history(m)
        assert (await _ask(u, "Asked during the outage"))["history_id"] is None
        r = await u.get(URL)
        assert r.status_code == 503 and r.json()["error"]["code"] == "HISTORY_UNAVAILABLE"
        assert r.json()["error"]["retryable"] is True
        # The account can't be deleted while the saved questions can't be; nothing is removed.
        assert (await u.delete("/api/v1/users/me")).status_code == 503
        e = (await u.post("/api/v1/exports", json={"export_type": "data_export", "format": "json"})).json()
        await drain_jobs()
        assert (await u.get(f"/api/v1/exports/{e['id']}")).json()["status"] != "completed"
    assert (await u.get("/api/v1/users/me")).status_code == 200
    assert len((await u.get(URL)).json()["items"]) == 1


async def test_without_a_history_database_the_app_works_as_before(make_user, monkeypatch):
    monkeypatch.setattr(get_settings(), "history_database_url", SecretStr(""))
    u = make_user()
    assert (await _ask(u, "Nothing is saved"))["history_id"] is None
    assert (await u.get(URL)).json() == {"enabled": False, "items": [], "related": [], "next_cursor": None}
    assert (await u.delete("/api/v1/users/me")).status_code == 200


def test_neon_connection_string_is_accepted_as_pasted():
    s = Settings(_env_file=None, history_database_url="postgresql://o:p%40w@ep-x-pooler.ap-southeast-1.aws.neon.tech/"
                                                      "neondb?sslmode=require&channel_binding=require")
    assert s.history_dsn == "postgresql://o:p%40w@ep-x-pooler.ap-southeast-1.aws.neon.tech/neondb"
    assert s.history_db_host.endswith("neon.tech")
    assert "p%40w" not in repr(s)
