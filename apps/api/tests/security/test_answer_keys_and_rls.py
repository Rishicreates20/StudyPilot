"""Quiz answer keys never leave the server before submission; attempts are immutable; Postgres RLS isolates
tenants even for direct SQL as the `authenticated` role (what a Supabase client would use)."""

import json
import uuid

import asyncpg
import pytest

from tests.conftest import TEST_DB, drain_jobs

pytestmark = pytest.mark.db
DSN = TEST_DB.replace("postgresql+asyncpg://", "postgresql://")


async def _quiz(u, n=4):
    goal = (await u.post("/api/v1/goals", json={"title": "Biology"})).json()
    job = (await u.post("/api/v1/roadmaps/generate", json={"goal_id": goal["id"]})).json()
    await drain_jobs()
    rid = (await u.get(f"/api/v1/jobs/{job['job_id']}")).json()["result"]["roadmap_id"]
    rm = (await u.post(f"/api/v1/roadmaps/{rid}/activate")).json()
    tid = rm["modules"][0]["topics"][0]["id"]
    r = await u.post("/api/v1/assessments/generate", json={
        "topic_id": tid, "question_count": n, "question_types": ["mcq", "true_false", "short_answer"]})
    assert r.status_code == 201
    return goal, tid, r


FORBIDDEN = ("is_correct", "correct", "answer_key", "explanation", "accepted_answers", "rubric", "correct_option_id",
             "correct_value")


def _keys(obj, out=None):
    out = set() if out is None else out
    if isinstance(obj, dict):
        for k, v in obj.items():
            out.add(k)
            _keys(v, out)
    elif isinstance(obj, list):
        for v in obj:
            _keys(v, out)
    return out


async def test_no_answer_key_leakage_before_submission(make_user):
    u = make_user()
    _, tid, gen = await _quiz(u)
    fetched = await u.get(f"/api/v1/assessments/{gen.json()['id']}")
    listed = await u.get("/api/v1/assessments", params={"topic_id": tid})
    for payload in (gen.json(), fetched.json(), listed.json()):
        leaked = _keys(payload) & set(FORBIDDEN)
        assert not leaked, leaked
        assert "offline sample answer" not in json.dumps(payload).lower()  # fake explanations' text
    # Results (with keys) only exist after submission.
    attempt = (await u.post(f"/api/v1/assessments/{gen.json()['id']}/attempts")).json()
    r = await u.get(f"/api/v1/attempts/{attempt['attempt_id']}")
    assert r.status_code == 409 and r.json()["error"]["code"] == "ATTEMPT_NOT_SUBMITTED"


async def test_double_submission_is_rejected_and_attempt_immutable(make_user):
    u = make_user()
    _, _, gen = await _quiz(u, n=2)
    quiz = gen.json()
    attempt = (await u.post(f"/api/v1/assessments/{quiz['id']}/attempts")).json()
    body = {"attempt_id": attempt["attempt_id"],
            "responses": [{"question_id": q["id"], "answer": {"option_id": "b"} if q["type"] == "mcq"
                           else {"value": True}} for q in quiz["questions"]]}
    first = await u.post(f"/api/v1/assessments/{quiz['id']}/submit", json=body)
    assert first.status_code == 200, first.text
    second = await u.post(f"/api/v1/assessments/{quiz['id']}/submit", json=body)
    assert second.status_code == 409 and second.json()["error"]["code"] == "ATTEMPT_ALREADY_SUBMITTED"
    stored = (await u.get(f"/api/v1/attempts/{attempt['attempt_id']}")).json()
    assert stored["score"] == first.json()["score"]

    conn = await asyncpg.connect(DSN)
    try:
        with pytest.raises(asyncpg.RaiseError):
            await conn.execute("update quiz_attempts set score = 0 where id = $1",
                               uuid.UUID(attempt["attempt_id"]))
    finally:
        await conn.close()


async def test_submission_validation(make_user):
    u = make_user()
    _, _, gen = await _quiz(u, n=2)
    quiz = gen.json()
    q = quiz["questions"][0]
    bad_q = await u.post(f"/api/v1/assessments/{quiz['id']}/submit",
                         json={"responses": [{"question_id": str(uuid.uuid4()), "answer": {"option_id": "a"}}]})
    assert bad_q.status_code == 422
    dup = await u.post(f"/api/v1/assessments/{quiz['id']}/submit", json={"responses": [
        {"question_id": q["id"], "answer": {"option_id": "a"}},
        {"question_id": q["id"], "answer": {"option_id": "b"}}]})
    assert dup.status_code == 422
    two = await u.post(f"/api/v1/assessments/{quiz['id']}/submit", json={"responses": [
        {"question_id": q["id"], "answer": {"option_id": "a", "value": True}}]})
    assert two.status_code == 422


async def _as_user(conn, uid):
    await conn.execute(
        "select set_config('request.jwt.claim.sub', $1, true), set_config('role', 'authenticated', true)", str(uid))


async def test_rls_isolates_tenants_at_the_database(make_user):
    a, b = make_user(), make_user()
    await _quiz(a, n=2)
    await a.post("/api/v1/documents/text", json={"title": "A notes", "text": "alpha beta gamma " * 30})
    await drain_jobs()
    await b.get("/api/v1/users/me")

    conn = await asyncpg.connect(DSN)
    try:
        async with conn.transaction():
            await _as_user(conn, a.id)
            assert await conn.fetchval("select count(*) from goals") == 1
            assert await conn.fetchval("select count(*) from document_chunks") >= 1
            # Answer keys are server-only even for their owner.
            with pytest.raises(asyncpg.InsufficientPrivilegeError):
                await conn.fetchval("select count(*) from question_answer_keys")
        async with conn.transaction():
            await _as_user(conn, b.id)
            for table in ("goals", "roadmaps", "roadmap_topics", "lessons", "documents", "document_chunks",
                          "assessments", "questions", "quiz_attempts", "jobs", "topic_mastery"):
                assert await conn.fetchval(f"select count(*) from {table}") == 0, table  # noqa: S608
            assert await conn.fetchval("select count(*) from profiles") == 1
        async with conn.transaction():
            await _as_user(conn, b.id)
            with pytest.raises(asyncpg.InsufficientPrivilegeError):  # WITH CHECK blocks writing as someone else
                await conn.execute("insert into goals (user_id, title) values ($1, 'x')", a.id)
        async with conn.transaction():
            await _as_user(conn, b.id)
            n = await conn.execute("update goals set title = 'pwned' where user_id = $1", a.id)
            assert n == "UPDATE 0"
        async with conn.transaction():
            await conn.execute("set local role anon")
            with pytest.raises(asyncpg.InsufficientPrivilegeError):
                await conn.fetchval("select count(*) from goals")
    finally:
        await conn.close()


async def test_resource_catalogue_is_read_only_and_activity_is_private(make_user):
    """RES-09 at the database: learners read the shared catalogue but can't change it, and can't see or write
    anyone else's saves, progress, notes or reports."""
    a, b = make_user(), make_user()
    await a.get("/api/v1/users/me")
    await b.get("/api/v1/users/me")
    conn = await asyncpg.connect(DSN)
    try:
        src = await conn.fetchval("select id from source_registry where provider_code = 'openstax'")
        rid = await conn.fetchval(
            "insert into learning_resources (source_id, external_id, resource_type, title, canonical_url, "
            "availability_status) values ($1, $2, 'textbook', 'RLS book', 'https://openstax.org/rls', 'available') "
            "returning id", src, uuid.uuid4().hex)
        await conn.execute("insert into user_resource_saves (user_id, resource_id) values ($1, $2)", a.id, rid)
        await conn.execute("insert into user_video_progress (user_id, resource_id, player_provider) "
                           "values ($1, $2, 'external')", a.id, rid)
        await conn.execute("insert into user_resource_feedback (user_id, resource_id, feedback_type) "
                           "values ($1, $2, 'broken')", a.id, rid)
        async with conn.transaction():
            await _as_user(conn, b.id)
            assert await conn.fetchval("select count(*) from learning_resources where id = $1", rid) == 1
            assert await conn.fetchval("select count(*) from source_registry") >= 7
            for table in ("user_resource_saves", "user_video_progress", "user_resource_feedback"):
                assert await conn.fetchval(f"select count(*) from {table}") == 0, table  # noqa: S608
        for stmt, args in (
            ("update learning_resources set title = 'pwned' where id = $1", (rid,)),
            ("update source_registry set enabled = false", ()),
            ("insert into source_registry (provider_code, name, source_type, integration_method) "
             "values ('evil', 'Evil', 'other', 'curated_catalogue')", ()),
            ("update user_resource_feedback set status = 'dismissed' where resource_id = $1", (rid,)),
            ("insert into user_resource_saves (user_id, resource_id) values ($2, $1)", (rid, a.id)),
        ):
            async with conn.transaction():
                await _as_user(conn, b.id)
                with pytest.raises(asyncpg.InsufficientPrivilegeError):
                    await conn.execute(stmt, *args)
        async with conn.transaction():
            await conn.execute("update learning_resources set availability_status = 'suppressed' where id = $1", rid)
            await _as_user(conn, a.id)
            assert await conn.fetchval("select count(*) from learning_resources where id = $1", rid) == 0
    finally:
        await conn.close()
