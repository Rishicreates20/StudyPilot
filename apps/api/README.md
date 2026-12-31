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
| `TAVILY_API_KEY` | web search in the AI tutor, when a learner turns it on for a question | answers use the learner's documents only |
| `YOUTUBE_API_KEY` | live video discovery and the hourly catalogue health check | recommendations use the curated catalogue only |
| `HISTORY_DATABASE_URL` | separate Postgres with pgvector (e.g. Neon) for learners' AI questions and answers. The table is created on first use. Deleting a user directly in Supabase doesn't reach it; `DELETE /users/me` does | questions aren't saved |
| `PRACTICE_ENABLED` | coding practice is launched: CS learners get the Today card and menu item, and /practice opens. Set `true` once the judge is live, then redeploy the API | the whole section is hidden for everyone and /practice links go back to Today |
| `JUDGE_URL`, `JUDGE_API_KEY` | coding practice: the [Code+ judge](https://github.com/Rishicreates20/Runbox_22026/tree/main/judge) runs submissions inside runbox. The key is the judge's `JUDGE_API_KEY`, sent as `X-Judge-Key`, and stays on the server | practice problems open, but Run and Submit say running code is off |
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
| RAG | `POST /ai/ask` (answers from the learner's documents, with citations; `web: true` allows one round of web searches; questions such as "what did I ask on Monday?" are answered from the saved history), `GET /ai/ask/options` |
| Tutor chat | `POST /ai/tutor/messages` (a stream of server-sent events; `web: true` allows one round of web searches), `GET /ai/tutor/messages` (the chat so far) |
| Question history | `GET /ai/history?q=`, `GET/DELETE /ai/history/{id}`, `DELETE /ai/history` (saved in a separate database, `HISTORY_DATABASE_URL`) |
| Assessments | `POST /assessments/generate`, `GET /assessments`, `GET /assessments/{id}`, `POST /assessments/{id}/attempts`, `POST /assessments/{id}/submit`, `GET /attempts/{id}` |
| Mastery | `GET /goals/{id}/mastery`, `POST /goals/{id}/next-step`, `GET/PATCH /recommendations` |
| Flashcards | `POST/GET /flashcards`, `POST /flashcards/generate`, `GET /flashcards/due`, `GET/PATCH/DELETE /flashcards/{id}`, `POST /flashcards/{id}/review`, `GET /flashcards/{id}/reviews` |
| Analytics | `GET /analytics/overview`, `GET /analytics/goals/{id}` |
| Resources (v1.1) | `GET /resources/recommendations?topic_id=`, `GET /resources/search?q=`, `GET /sources`, `GET /resources/library`, `GET /resources/{id}`, `POST /resources/{id}/save`, `/progress`, `/feedback`, `GET/POST /resources/{id}/notes`, `PATCH/DELETE /resource-notes/{id}` |
| Moderation (v1.1) | `GET /admin/resource-feedback`, `POST /admin/resources/{id}/moderation`, `POST /admin/resources`, `PATCH /admin/sources/{code}` |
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

## Deploying to Vercel and Supabase (serverless, free tier)

Vercel can't keep a worker process running. With `JOBS_INLINE=true`, a queued job runs inside the request that
polls it (`GET /jobs/{id}`, document status, export status). It uses the same retry and dead-letter path as the
worker. Upkeep (stale-lease recovery and the catalogue health check) runs at most every 10 minutes, during polls.
Jobs left behind when a learner closes the app are finished by `POST /api/v1/cron/jobs`, which
`.github/workflows/reminders.yml` calls with the same `CRON_SECRET` as the reminders.
`index.py` is the entrypoint, and `requirements.txt` mirrors `pyproject.toml`.

**1. Run the migrations once**, from any machine:

```bash
DATABASE_URL='postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres' \
  alembic upgrade head
```

Use the session pooler on port 5432 or the direct connection. Don't use the transaction pooler on 6543 for
migrations. The migration creates the tables, the RLS policies, the private `documents` and `exports` buckets,
and the sign-up trigger that creates profiles.

**2. Set these environment variables on the Vercel API project.**

| Variable | Value |
|---|---|
| `ENVIRONMENT` | `production` |
| `DATABASE_URL` | Supabase "Transaction pooler" string, pasted as is (`postgresql://postgres.<ref>:...:6543/postgres`). It's rewritten for asyncpg, and port 6543 turns on pooler-safe settings and TLS automatically. **Secret.** |
| `SUPABASE_URL` | `https://<ref>.supabase.co` (JWTs are verified against its JWKS, so no JWT secret is needed) |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key. **Secret.** Never set it on the web project. |
| `STORAGE_BACKEND` | `supabase` |
| `JOBS_INLINE` | `true` |
| `WORKER_VISIBILITY_TIMEOUT_SECONDS` | Just above the function's max duration, e.g. `330` for 300 s |
| `CORS_ORIGINS` | `["https://studypilot-web.vercel.app"]` (a JSON list; add your custom domain later) |
| `PUBLIC_API_BASE_URL` | The API's own URL, e.g. `https://studypilot-api.vercel.app` |
| `AI_PROVIDER` | `gemini` |
| `AI_TEXT_MODEL` | `gemini-3.5-flash-lite` (fast on free AI Studio keys; optional fallback `AI_FALLBACK_PROVIDER=gemini`, `AI_FALLBACK_TEXT_MODEL=gemini-3.8-flash`) |
| `AI_EMBEDDING_MODEL` | `gemini-embedding-001` (with `EMBEDDING_DIMENSIONS=1536`, the default) |
| `GEMINI_API_KEY` | **Secret.** |
| `TAVILY_API_KEY` | Optional. **Secret.** Without it, the tutor's web search switch is hidden. |
| `YOUTUBE_API_KEY` | Optional. **Secret.** Without it, video lists come from the curated catalogue only. |
| `REDIS_URL` | Optional (e.g. Upstash free tier). Without it, rate limits and caches are per function instance. |

Set the function's max duration as high as the plan allows (Settings > Functions), because generating a roadmap
can take 20 to 60 seconds. Check `/readyz` after deploying. It reports the database, Redis and embedding
dimensions.

## Uploaded notes (PDF, Word, text, photos)

- The web app uploads files **straight to the private `documents` bucket** with a signed URL
  (`POST /documents/upload`, then `POST /documents/{id}/complete`). Vercel functions reject request bodies over
  about 4.5 MB, so `POST /documents/file` is only for small files and tests.
- Files go up to `MAX_UPLOAD_BYTES` (100 MB). The free Supabase plan caps one stored object at 50 MB (and the
  bucket at 25 MB), so files over `UPLOAD_PART_BYTES` (20 MB) are uploaded as `{path}.part001`, `.part002`, …
  (`parts` in the upload response) and joined again on the server. Downloads return the part URLs in order.
- Typed PDFs, Word, text and Markdown are parsed on the server (pypdf, python-docx), which costs no AI credits.
  Only photos and **scanned** PDFs (no selectable text) go to the vision model. Scanned pages are read in
  background jobs of `OCR_BATCH_PAGES` (12) pages, one job per status poll when jobs run inline. Inside a job,
  `OCR_CONCURRENCY` (6) pages are read at once, each sent as a ~250 KB JPEG (the page's scan photo shrunk to
  1600 px) or, for other pages, as a one-page PDF. When Gemini refuses to copy a printed page word for word
  (finish reason RECITATION) the page is read again as complete study notes. Pages already read are kept in
  `{dir}/ocr/bNNN.json`, so a retry only reads the pages that failed. Limits: `SCANNED_PDF_OCR_MAX_PAGES` (400),
  `OCR_TIMEOUT_SECONDS` (60, per page); `SCANNED_PDF_OCR_ENABLED=false` turns it off. A PDF where at least a quarter of
  the pages have no text gets those pages read too.
- Roadmaps built from notes see chunks sampled evenly across the whole source (up to 16,000 characters), so a
  long PDF shapes the plan by all its chapters. Lessons pull matching passages from the learner's notes, and
  quizzes can be written from a source alone (`document_ids` with no `topic_id`).

## Streaks, reminders, missed-question review and share cards

- **Streaks.** A day counts when the learner logs a study session, reviews a card or submits a quiz, in their own
  time zone. `GET /analytics/overview` returns `streak_days`, `best_streak_days` and `studied_today`. Today's
  missing activity doesn't break the streak until the day is over.
- **Missed-question review.** Each question answered wrong becomes a card in the "Missed questions" deck
  (`origin: quiz_miss`), scheduled by the same FSRS / SM-2 scheduler as every other card. Missing it again brings
  the existing card back to the front instead of adding a duplicate. The submit response has `review_cards_added`.
  Learners can turn it off with `preferences.review_missed_questions`.
- **Daily reminders.** `.github/workflows/reminders.yml` calls `POST /api/v1/cron/reminders` every hour with
  `Authorization: Bearer $CRON_SECRET`. Each learner gets at most one reminder per local day, after the time they
  picked and on the days they picked, and none if they already studied that day. The reminder is always an in-app
  notification, plus an email when an email provider is set. Emails have a signed one-click unsubscribe link.
- **Share cards.** `POST /share-links {goal_id}` gives a random link to a public, read-only progress card at
  `PUBLIC_WEB_BASE_URL/s/<token>`, served by `GET /public/share/{token}` (no sign-in, rate-limited per IP).
  The card shows the first name (optional), goal, progress, streak and mastery, and never an email or answers.
  `DELETE /share-links/{id}` turns it off.

**Set up reminders (free).**

1. Make a long random secret, e.g. `python -c "import secrets; print(secrets.token_urlsafe(32))"`.
2. Add it as `CRON_SECRET` (sensitive) on the Vercel API project, and as the `CRON_SECRET` repository secret on
   GitHub (Settings > Secrets and variables > Actions). Optionally set the repository variable
   `STUDYPILOT_API_URL` if the API isn't at `https://studypilot-api-phi.vercel.app`.
3. Set `PUBLIC_WEB_BASE_URL` on the API project to the web app's URL.
4. Pick an email provider, or skip this for in-app reminders only:
   - **Resend** (100 emails a day free): `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, and `EMAIL_FROM` on a domain
     you've verified in Resend. Without a verified domain, Resend only delivers to your own address.
   - **Gmail SMTP** (no domain needed, about 500 a day): turn on 2-step verification, create an app password,
     then `EMAIL_PROVIDER=smtp`, `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USERNAME=<address>`,
     `SMTP_PASSWORD=<app password>`, `EMAIL_FROM="StudyPilot <address>"`.

GitHub pauses scheduled workflows in a repository with no activity for 60 days; any push turns them back on.

## Pre-launch: early access and invite-only mode

- **The form.** `POST /early-access` (public, rate-limited per IP by `EARLY_ACCESS_RATE_LIMIT_PER_MINUTE`) stores
  one row per email in `early_access_signups`: name, optional college and graduation year, main goal, optional exam month,
  whether they're open to a feedback call, the 18+ and contact consents with the exact wording shown, UTM tags and
  a referral code. Sending it again corrects the details but never the consent record or first-touch attribution.
  A hidden spam-trap field (`website`) makes bots look successful and stores nothing. The table is server-only.
- **Confirmation email.** With an email provider and `EARLY_ACCESS_TOKEN_SECRET` (or `CRON_SECRET`) set, the form
  sends a double opt-in email, at most once an hour per address. Its two HMAC-signed links open
  `/early-access/confirm` and `/early-access/delete`; each shows a button, so mail scanners can't confirm or delete.
  Deleting removes the row.
- **Invite-only access.** With `INVITE_ONLY=true`, every signed-in request needs an address whose row has
  `invited_at` set, or one listed in `FOUNDER_EMAILS`. Everyone else, anonymous preview accounts included, gets
  `403 INVITE_REQUIRED`, and the web app shows an "invite-only" screen. Invite a cohort in the Supabase SQL editor:

  ```sql
  update public.early_access_signups set invited_at = now(), cohort = 1
  where email in ('first@college.edu.in', 'second@college.edu.in');
  ```

- **Invite emails.** Every invited address gets one "you're in" email with the app link, `FEEDBACK_FORM_URL` and
  `FOUNDER_CONTACT_EMAIL`, with a blind copy to `INVITE_COPY_TO` (default `FOUNDER_EMAILS`). The hourly cron
  (`POST /api/v1/cron/invites`, run by `.github/workflows/reminders.yml`) sends them to anyone invited since the
  last run. With `AUTO_INVITE_LIMIT=100`, each new signup is invited and emailed at once until 100 are in.

  Set `NEXT_PUBLIC_PRELAUNCH=1` on the web project at the same time: it swaps sign-up buttons for the form and
  hides the no-account preview.

## Learning resources and video lectures (blueprint v1.1)

The v1.1 patch adds a resource subsystem. Each roadmap topic gets ranked video lectures, readings and practice,
with the source and rights shown for each one.

- **Catalogue.** `source_registry` is seeded with NPTEL, SWAYAM, NCERT ePathshala, Khan Academy, MIT OCW, OpenStax
  and YouTube, each with its trust tier, official domains and a usage policy. `learning_resources` holds the
  canonical records. YouTube results are added to it automatically and deduplicated by video id. Curated entries,
  such as official course pages and textbook chapters, are added by moderators with `POST /admin/resources`.
  Learners can read the catalogue but only the server can write it.
- **Ranking.** Each result gets a score: 30% topic relevance, 20% source confidence, 15% level fit, 10% language,
  10% time fit, 10% freshness and availability, and 5% learner feedback. After scoring:
  - Off-topic and unavailable items are dropped.
  - Each creator gets at most two slots.
  - A non-video resource is included when one fits.
  - Every result carries its match reason, badges and score components. Each recommendation is logged in
    `resource_recommendation_events`, so the weights can be tuned later.
- **No invented metadata.** Language, captions, level and duration come only from the provider. A filter never
  matches an unknown value. Items with unknown rights are link-only.
- **Playback.** Videos the provider allows to be embedded return an `embed_url` for the official YouTube IFrame
  player. Everything else opens on the provider's site. Nothing is downloaded or rehosted.
- **Progress.**
  - The client reports only player events and positions.
  - Watch time is credited from wall-clock time, at most 2x playback speed.
  - The server marks a video completed at 90% watched.
  - Progress never touches `topic_mastery` or topic status. Responses suggest a quiz, lesson recap, flashcards or
    a note instead.
- **Quota and fallback.**
  - Live searches are cached for 6 hours and capped at `YOUTUBE_DAILY_SEARCH_BUDGET` per day for the whole app (default 90)
    and `VIDEO_SEARCH_DAILY_LIMIT_PER_USER` per learner (default 10). Past either cap the catalogue is served with
    `degraded_reason` `quota_exhausted` or `daily_limit`.
  - When the budget runs out or YouTube fails, results come from the stored catalogue. The response then has
    `degraded: true`, the reason, and `last_refreshed_at`.
  - The worker re-checks stale videos every hour and marks removed or private ones unavailable.
- **Reports and moderation.**
  - Learners can report a resource as broken, irrelevant, low quality, unsuitable, outdated or misleading.
  - When three different learners report a problem, the item is hidden until a moderator reviews it.
  - Moderators are users whose Supabase `app_metadata.studypilot_role` is `moderator` or `admin`. That field can
    only be set with the service role.
  - Moderators see the report queue without reporter identities. Every moderator action is audit-logged.
- **Verified channels.** Five official YouTube channels are trusted by default. They were shortlisted for
  learners aged 13 to 40s, from school to university to career skills:

  | Channel | Source code | Who it's for |
  |---|---|---|
  | NPTEL | `nptel` | University and engineering (IITs and IISc) |
  | Khan Academy | `khan_academy` | School maths, science and computing |
  | NCERT OFFICIAL | `ncert_epathshala` | Indian school curriculum, English and Hindi |
  | MIT OpenCourseWare | `mit_ocw` | Full university lectures |
  | freeCodeCamp.org | `freecodecamp` | Programming and career skills |

  Videos from these channels get the source's trust level and an "Official ..." badge. Other YouTube videos still
  appear, ranked as community content. To change the list, set `YOUTUBE_VERIFIED_CHANNELS` (JSON that maps a
  channel id to a source code).

## Usage limits and error tracking

Gemini's free tier and the YouTube Data API allow very little, so one learner must not be able to use it all up.

| Limit | Env var | Default | When hit |
| --- | --- | --- | --- |
| AI generations per learner per minute | `RATE_LIMIT_AI_PER_MINUTE` | 3 | 429 `RATE_LIMITED`, `Retry-After` in seconds |
| AI generations per learner per day | `AI_DAILY_LIMIT_PER_USER` | 30 | 429 `AI_DAILY_LIMIT`, not retryable, `Retry-After` until midnight |
| AI generations per day, whole app | `AI_DAILY_LIMIT_GLOBAL` | off | 429 `AI_CAPACITY_REACHED` |
| Live video searches per learner per day | `VIDEO_SEARCH_DAILY_LIMIT_PER_USER` | 10 | saved catalogue served, `degraded_reason: daily_limit` |
| Live video searches per day, whole app | `YOUTUBE_DAILY_SEARCH_BUDGET` | 90 | saved catalogue served, `degraded_reason: quota_exhausted` |

AI generations are `POST /roadmaps/generate`, `/lessons/generate`, `/assessments/generate`, `/flashcards/generate`,
`/ai/ask`, and retrying a failed roadmap job. Days end at midnight in `USAGE_DAY_TIMEZONE` (default `Asia/Kolkata`).
The counters live in Postgres (`usage_counters`, migration 0003) because serverless instances share no memory; if
that table can't be reached the request is allowed and the error is reported. `GET /users/me/usage` returns what's
left today, which the web app shows on the Profile screen.

Error tracking uses Sentry and is off until `SENTRY_DSN` is set. Unhandled errors, 5xx app errors and crashed jobs are
reported with the learner's id only: auth headers, cookies, request bodies and emails are stripped.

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
- v1.1 replaced the v1.0 per-user `resources` cache table and the old `GET /resources` endpoint with the shared
  catalogue and `/resources/search`. Migration `0002_resources` drops that table. It only held cached search
  results.
- Not built yet from v1.1: personal playlists, syllabus and exam mapping, study groups and a low-bandwidth mode.
  These are P2 or P3 in the spec. Saves with a named collection cover basic playlists.
