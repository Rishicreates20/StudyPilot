# StudyPilot API

FastAPI modular monolith plus a background worker for StudyPilot. It covers goals, AI roadmaps, lessons at three
depths, the learner's own documents with hybrid RAG, quizzes with server-side grading, mastery, flashcards (FSRS-5 or
SM-2), analytics, YouTube resources and exports.

## Quick start

```bash
cd apps/api
cp .env.example .env                    # fill in credentials (see below)
docker compose up --build               # db + redis + migrate + api + worker, fake AI and local storage by default
open http://localhost:8000/docs
```

Without Docker:

```bash
python3.12 -m venv .venv && . .venv/bin/activate
pip install -e ".[dev]"
alembic upgrade head                    # applies migrations/sql/0001_init.sql
uvicorn app.main:app --reload           # API
python -m app.workers.task_runner       # worker (separate shell)
```

Against Supabase, run `alembic upgrade head` with `DATABASE_URL` pointed at the direct connection (port 5432). The
migration detects Supabase (the `auth` schema and roles) and adds the `auth.users` foreign key, a sign-up trigger
that creates the profile, and the private `documents` and `exports` buckets.

## Credentials it needs

| Variable | Needed for | Without it |
|---|---|---|
| `DATABASE_URL` | everything | does not start |
| `SUPABASE_URL` | JWT verification via JWKS, Storage | required in staging/production |
| `SUPABASE_JWT_SECRET` | only legacy HS256 projects | JWKS is used |
| `SUPABASE_SERVICE_ROLE_KEY` | Storage uploads, signed URLs, deletes | use `STORAGE_BACKEND=local` in dev |
| `GEMINI_API_KEY` or `OPENAI_API_KEY` | roadmaps, lessons, quizzes, RAG, embeddings, image OCR | `AI_PROVIDER=fake` (local/test only) |
| `YOUTUBE_API_KEY` | `/resources` | endpoint returns 503 `RESOURCES_NOT_CONFIGURED` |
| `REDIS_URL` | shared rate limits and caches | in-process fallback (fine for one instance) |

The service-role key and AI keys are read only on the server. The frontend needs only the Supabase URL and anon key
to sign users in, and sends `Authorization: Bearer <access_token>` to this API.

## Layout

```
app/
  core/        settings, errors and envelope, request ids, DB sessions with RLS context, auth, Redis
  models/      SQLAlchemy models (26 tables)
  schemas/     Pydantic v2 request/response models (inputs are extra="forbid")
  ai/          provider abstraction (Gemini, OpenAI, Fake), versioned prompts, output schemas, injection guard
  services/    FSRS/SM-2, mastery, chunking, extraction, storage, SSRF-safe fetch, PDF/Markdown exporter
  modules/     one router (and service where needed) per domain
  workers/     Postgres job queue runner and task handlers
migrations/    Alembic, which runs migrations/sql/*.sql
tests/         unit, integration, security
```

## Endpoints (all under `/api/v1`, all require a Supabase JWT)

| Area | Routes |
|---|---|
| Profile | `GET/PATCH/DELETE /users/me` |
| Goals | `POST/GET /goals`, `GET/PATCH/DELETE /goals/{id}` |
| Roadmaps | `POST /roadmaps/generate` (job), `GET/PATCH /roadmaps/{id}`, `GET /goals/{id}/roadmap(s)`, `POST /roadmaps/{id}/activate`, `GET /topics/{id}`, `PATCH /topics/{id}/progress` |
| Lessons | `POST /lessons/generate` (`simpler`/`standard`/`deep`), `GET /topics/{id}/lesson(s)`, `GET /lessons/{id}`, `POST/GET /study-sessions` |
| Documents | `POST /documents/upload` + `/{id}/complete` (signed upload), `POST /documents/file`, `/text`, `/link` (web or YouTube), `GET /documents`, `GET/PATCH/DELETE /documents/{id}`, `/status`, `/retry`, `/download` |
| RAG | `POST /ai/ask` (answers only from the learner's documents, with citations) |
| Assessments | `POST /assessments/generate`, `GET /assessments`, `GET /assessments/{id}`, `POST /assessments/{id}/attempts`, `POST /assessments/{id}/submit`, `GET /attempts/{id}` |
| Mastery | `GET /goals/{id}/mastery`, `POST /goals/{id}/next-step`, `GET/PATCH /recommendations` |
| Flashcards | `POST/GET /flashcards`, `POST /flashcards/generate`, `GET /flashcards/due`, `GET/PATCH/DELETE /flashcards/{id}`, `POST /flashcards/{id}/review`, `GET /flashcards/{id}/reviews` |
| Analytics | `GET /analytics/overview`, `GET /analytics/goals/{id}` |
| Resources | `GET /resources?q=&language=en\|hi\|or&duration=short\|medium\|long` |
| Exports | `POST/GET /exports`, `GET /exports/{id}` (PDF, Markdown, JSON, CSV) |
| Jobs | `GET /jobs`, `GET /jobs/{id}`, `POST /jobs/{id}/retry`, `POST /jobs/{id}/cancel` |
| Notifications | `GET/DELETE /notifications`, `GET /notifications/unread-count`, `PATCH /notifications/{id}`, `POST /notifications/read-all` |
| Health | `GET /healthz` (liveness), `GET /readyz` (DB, Redis, embedding dimension) |

The full schema is in [`openapi.json`](openapi.json). Regenerate it with
`AI_PROVIDER=fake python -c "import json; from app.main import app; print(json.dumps(app.openapi(), indent=2))" > openapi.json`.

Long work (roadmap generation, document ingestion, exports) returns `202` with a job id; poll `GET /jobs/{id}`.
AI generation writes (lessons, assessments, submissions) accept an `Idempotency-Key` header.

Errors always use one envelope:

```json
{"error": {"code": "NOT_FOUND", "message": "Goal not found.", "retryable": false,
           "correlation_id": "4f1c...", "details": null}}
```

## Security model

- Every protected route verifies the Supabase JWT (JWKS for ES256/RS256/EdDSA, or HS256 with the legacy secret,
  audience and expiry checked). The user id comes only from the token's `sub`; request bodies cannot carry one.
- Each request runs in a transaction as the Postgres `authenticated` role with `request.jwt.claim.sub` set, so RLS
  owner policies apply on top of the explicit `user_id` filters in every query. Composite foreign keys
  `(id, user_id)` stop a row from pointing at another user's parent.
- Another user's id returns 404, never 403, so ids cannot be probed.
- Quiz answer keys live in `question_answer_keys`, which has no grants or policies for `authenticated`. They are read
  only by the grader in an elevated block and returned only after submission. Submitted attempts are immutable
  (trigger).
- Storage buckets are private. Downloads use signed URLs that live 5 minutes.
- Text from documents and the web is fenced as untrusted in prompts, and screened for prompt injection (English,
  Hindi, Odia) before it is used. Blocked attempts are logged.
- URL fetching resolves DNS and refuses private, loopback and link-local addresses, including after redirects.
- Rate limits are per user: 120/min default, 12/min for AI, 10/min for uploads.

## Tests

```bash
docker compose up -d db          # or any Postgres 16 with pgvector
pytest -q                        # unit + integration + security
```

`tests/conftest.py` recreates a `studypilot_test` database from the migration SQL (`TEST_DATABASE_URL` to override).
Tests use the fake AI provider and in-memory storage, so they need no API keys. Security tests cover cross-user access
(BOLA) on every resource type, RLS with a raw `authenticated` connection, answer-key leaks before submission, forged
and expired tokens, body `user_id` rejection and prompt-injection blocking.

## Notes and deviations

- The build prompt listed `/quizzes` and `/sources`; the API uses `/assessments` and `/documents` with the table
  names from the architecture blueprint, which has more tables than the prompt's 19.
- Exports produce PDF (with Noto fonts for Devanagari and Odia), Markdown, JSON and CSV. PPTX is not implemented.
- Image uploads are read by the configured vision model, not a separate OCR engine.
- The job queue is Postgres `FOR UPDATE SKIP LOCKED`. Redis is used only for rate limits and caches.
