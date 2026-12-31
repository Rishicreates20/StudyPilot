"""Application settings, loaded from environment variables (see .env.example)."""

from __future__ import annotations

from functools import lru_cache
from typing import Literal
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

Language = Literal["en", "hi", "or"]
SUPPORTED_LANGUAGES: tuple[str, ...] = ("en", "hi", "or")


# Shortlisted official YouTube channels for learners aged 13 to 40s (school, university, career skills). Ids taken
# from the channels' public pages; re-check them with videos.list once YOUTUBE_API_KEY is set.
DEFAULT_VERIFIED_CHANNELS: dict[str, str] = {
    "UC640y4UvDAlya_WOj5U4pfA": "nptel",             # NPTEL (IITs/IISc): university and engineering courses
    "UC4a-Gbdw7vOaccHmFo40b9g": "khan_academy",      # Khan Academy: school maths, science, computing
    "UCT0s92hGjqLX6p7qY9BBrSA": "ncert_epathshala",  # NCERT OFFICIAL: Indian school curriculum, English + Hindi
    "UCEBb1b_L6zDS3xTUrIALZOw": "mit_ocw",           # MIT OpenCourseWare: full university lectures
    "UC8butISFwT-Wl7EV0hUK0BQ": "freecodecamp",      # freeCodeCamp.org: programming and career skills
}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # --- runtime ---
    environment: Literal["local", "test", "staging", "production"] = "local"
    log_level: str = "INFO"
    api_prefix: str = "/api/v1"
    cors_origins: list[str] = Field(default_factory=lambda: ["http://localhost:3000"])

    # --- database ---
    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/studypilot"
    db_pool_size: int = 5
    db_max_overflow: int = 5
    # Use NullPool + no prepared-statement cache when connecting through Supabase's transaction pooler (6543).
    db_use_transaction_pooler: bool = False  # forced on automatically for port 6543 (Supabase transaction pooler)
    # TLS to Postgres. "auto" requires it for Supabase hosts (or when the URL says sslmode=require) and skips it
    # for localhost.
    db_ssl: Literal["auto", "require", "disable"] = "auto"
    # Run user-scoped transactions as the `authenticated` role with the JWT sub set, so Postgres RLS is
    # enforced in addition to explicit user_id filters (defence in depth).
    db_enforce_rls: bool = True

    # --- question history: a separate Postgres database (e.g. Neon) for learners' AI questions and answers ---
    # Empty = questions aren't saved. The table is created on first use, so an empty database is enough.
    history_database_url: SecretStr = SecretStr("")

    # --- Supabase ---
    supabase_url: str = ""
    supabase_service_role_key: SecretStr = SecretStr("")
    supabase_jwt_secret: SecretStr = SecretStr("")  # legacy HS256 projects only
    supabase_jwt_audience: str = "authenticated"
    supabase_jwks_cache_seconds: int = 600
    storage_backend: Literal["supabase", "local", "memory"] = "supabase"
    storage_bucket_documents: str = "documents"
    storage_bucket_exports: str = "exports"
    storage_local_root: str = "./.storage"
    signed_url_ttl_seconds: int = 300
    public_api_base_url: str = "http://localhost:8000"

    # --- Redis / rate limits ---
    redis_url: str = ""
    rate_limit_default_per_minute: int = 120
    rate_limit_ai_per_minute: int = 3  # per learner; Gemini's free tier allows only a handful a minute in total
    rate_limit_upload_per_minute: int = 10

    # --- per-learner daily limits (stored in Postgres so they hold across serverless instances; 0 = off) ---
    ai_daily_limit_per_user: int = 30  # roadmaps, lessons, quizzes, flashcards, job retries
    # The live tutor chat has its own allowance, so asking about a lesson never uses up the lessons themselves.
    rate_limit_tutor_per_minute: int = 10
    tutor_daily_limit_per_user: int = 60
    ai_daily_limit_global: int = 0  # whole-app cap to stay under the provider's daily quota
    video_search_daily_limit_per_user: int = 10  # live YouTube searches; cached results don't count
    web_search_daily_limit_per_user: int = 15  # questions that searched the web
    usage_day_timezone: str = "Asia/Kolkata"  # daily limits reset at midnight here

    # --- error tracking (Sentry). Off unless SENTRY_DSN is set. ---
    sentry_dsn: SecretStr = SecretStr("")
    sentry_traces_sample_rate: float = 0.0
    sentry_release: str = ""

    # --- AI ---
    ai_provider: Literal["gemini", "openai", "fake"] = "gemini"
    ai_fallback_provider: Literal["gemini", "openai", "fake", ""] = ""
    ai_text_model: str = "gemini-3.5-flash-lite"  # fast on free AI Studio keys; heavier models time out
    ai_fallback_text_model: str = ""
    ai_embedding_provider: Literal["gemini", "openai", "fake", ""] = ""  # defaults to ai_provider
    ai_embedding_model: str = "gemini-embedding-001"
    embedding_dimensions: int = 1536  # must match document_chunks.embedding vector(N)
    ai_request_timeout_seconds: float = 60.0
    ai_retry_budget_seconds: float = 90.0  # no retry starts after this; timeouts are never retried
    ai_max_output_tokens: int = 8192
    ai_max_repair_attempts: int = 2
    gemini_api_key: SecretStr = SecretStr("")
    openai_api_key: SecretStr = SecretStr("")
    prompt_injection_policy: Literal["block", "flag"] = "block"

    # --- documents ---
    max_upload_bytes: int = 100 * 1024 * 1024
    # Files above this are uploaded as several objects (Supabase Free caps one object at 50 MB and the documents
    # bucket at 25 MB) and joined again when they're read.
    upload_part_bytes: int = 20 * 1024 * 1024
    # Scanned (image-only) pages are read by the vision model in batches, one batch per job, so long scans fit in
    # a serverless request. Typed PDFs are parsed locally for free.
    scanned_pdf_ocr_enabled: bool = True
    scanned_pdf_ocr_max_pages: int = 400
    ocr_batch_pages: int = 12  # pages per background job (one status poll on serverless)
    ocr_concurrency: int = 6  # pages read at the same time inside a job
    ocr_batch_max_bytes: int = 40 * 1024 * 1024  # batch PDFs are only stored; pages go to the model one by one
    ocr_timeout_seconds: float = 60.0  # per page
    max_documents_per_user: int = 200
    chunk_max_tokens: int = 512
    chunk_overlap_tokens: int = 64
    url_fetch_max_bytes: int = 5 * 1024 * 1024

    # --- web search for the AI tutor (Tavily). Off unless the key is set; learners turn it on per question. ---
    tavily_api_key: SecretStr = SecretStr("")
    web_search_max_results: int = 5  # per query; one question runs at most 3 queries
    web_search_timeout_seconds: float = 6.0
    web_search_daily_limit_global: int = 0  # whole-app cap to stay under the provider's quota; 0 = off

    # --- external ---
    youtube_api_key: SecretStr = SecretStr("")
    resource_cache_seconds: int = 6 * 3600  # search results are cached; search.list is expensive in quota
    # Google's default search.list bucket is small (~100/day). Stop live searches below it and serve the catalogue.
    youtube_daily_search_budget: int = 90
    # Channel id -> source_registry.provider_code for channels verified as an official source (e.g. NPTEL's own
    # channel). Only these get "Official ..." badges and the source's trust tier. JSON in the env var.
    youtube_verified_channels: dict[str, str] = Field(default_factory=lambda: dict(DEFAULT_VERIFIED_CHANNELS))
    resource_recheck_days: int = 7
    resource_report_suppress_threshold: int = 3  # distinct learners reporting a problem -> hidden pending review

    # --- coding practice: the Code+ judge (Runbox_22026/judge) that runs code inside runbox ---
    # Off = the whole section is hidden: no Today card, no menu item, and every /practice route answers 404.
    # Turn it on (PRACTICE_ENABLED=true) once the judge server is live.
    practice_enabled: bool = False
    # Empty = running code is off; learners can still read problems and write solutions.
    judge_url: str = ""
    judge_api_key: SecretStr = SecretStr("")  # the judge's JUDGE_API_KEY, sent as X-Judge-Key. Server only.
    judge_timeout_seconds: float = 45.0
    practice_runs_per_minute: int = 10

    # --- worker ---
    # Serverless mode (e.g. Vercel): no long-lived worker. A queued job is claimed and run inside the request
    # that polls it (GET /jobs/{id}, document status, export status), and periodic upkeep runs opportunistically.
    jobs_inline: bool = False
    worker_poll_interval_seconds: float = 1.0
    worker_visibility_timeout_seconds: int = 900
    worker_concurrency: int = 2

    # --- engagement: reminders and share cards ---
    # Shared secret for the scheduled reminder run (GET/POST /api/v1/cron/reminders, sent as a Bearer token).
    # Also signs one-click unsubscribe links. Unset = the cron endpoint answers 503.
    cron_secret: SecretStr = SecretStr("")
    # "none" keeps reminders in-app only. "resend" uses the Resend HTTP API; "smtp" any SMTP server
    # (e.g. a Gmail account with an app password, or Brevo).
    email_provider: Literal["none", "resend", "smtp"] = "none"
    email_from: str = "StudyPilot <onboarding@resend.dev>"
    email_reply_to: str = ""
    resend_api_key: SecretStr = SecretStr("")
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: SecretStr = SecretStr("")
    public_web_base_url: str = "http://localhost:3000"  # links in emails and share cards point here
    reminder_window_hours: int = 4  # a missed cron run still sends up to this long after the learner's time
    reminder_batch_limit: int = 300  # learners considered per run; stays under serverless time limits

    # --- pre-launch: early-access form and invite gating ---
    # INVITE_ONLY=1: only addresses in early_access_signups with invited_at set, or listed in FOUNDER_EMAILS, can
    # use the app; everyone else (anonymous preview accounts included) gets 403 INVITE_REQUIRED. Off by default.
    invite_only: bool = False
    founder_emails: str = ""  # comma-separated; always allowed in while INVITE_ONLY is on
    early_access_rate_limit_per_minute: int = 5  # form submissions per client IP
    # Signs the confirm and delete links in early-access emails. Falls back to CRON_SECRET. Unset = no emails.
    early_access_token_secret: SecretStr = SecretStr("")
    # Invite emails ("you're in"): sent to each invited address once, by the hourly cron run and right after an
    # auto-invite. Each email shows the feedback form and the founder's contact, and a blind copy goes to
    # INVITE_COPY_TO (falls back to FOUNDER_EMAILS). Needs an email provider.
    feedback_form_url: str = ""
    founder_contact_email: str = ""
    invite_copy_to: str = ""
    # >0: each new signup is invited at once while fewer than this many addresses are invited. 0 = invite by hand.
    auto_invite_limit: int = 0

    # --- flashcards ---
    flashcard_scheduler: Literal["fsrs", "sm2"] = "fsrs"
    fsrs_desired_retention: float = 0.9

    @field_validator("database_url")
    @classmethod
    def _asyncpg_url(cls, v: str) -> str:
        """Accept Supabase's connection strings as pasted (postgres:// or postgresql://) and keep only query
        options asyncpg understands; sslmode is handled through db_ssl."""
        v = v.strip()
        for prefix in ("postgres://", "postgresql://"):
            if v.startswith(prefix):
                v = "postgresql+asyncpg://" + v[len(prefix):]
        parts = urlsplit(v)
        query = [(k, val) for k, val in parse_qsl(parts.query) if k not in ("sslmode", "pgbouncer", "supa")]
        return urlunsplit(parts._replace(query=urlencode(query)))

    @property
    def db_host(self) -> str:
        return urlsplit(self.database_url).hostname or ""

    @property
    def db_port(self) -> int | None:
        try:
            return urlsplit(self.database_url).port
        except ValueError:
            return None

    @property
    def db_pooled(self) -> bool:
        return self.db_use_transaction_pooler or self.db_port == 6543

    @property
    def db_tls(self) -> bool:
        if self.db_ssl != "auto":
            return self.db_ssl == "require"
        return self.db_host.endswith((".supabase.co", ".supabase.com"))

    @property
    def history_dsn(self) -> str:
        """The connection string as asyncpg takes it. TLS is always on for remote hosts, so URL options such as
        sslmode and channel_binding (part of Neon's strings) are dropped."""
        raw = self.history_database_url.get_secret_value().strip()
        if not raw:
            return ""
        return urlunsplit(urlsplit(raw.replace("postgresql+asyncpg://", "postgresql://", 1))._replace(query=""))

    @property
    def history_db_host(self) -> str:
        return urlsplit(self.history_dsn).hostname or ""

    @property
    def founder_email_set(self) -> frozenset[str]:
        return frozenset(e.strip().lower() for e in self.founder_emails.split(",") if e.strip())

    @property
    def invite_copy_set(self) -> list[str]:
        raw = self.invite_copy_to or self.founder_emails
        return sorted({e.strip().lower() for e in raw.split(",") if e.strip()})

    @property
    def embedding_provider_name(self) -> str:
        return self.ai_embedding_provider or self.ai_provider

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @model_validator(mode="after")
    def _production_guards(self) -> Settings:
        if self.environment in ("staging", "production"):
            if "fake" in (self.ai_provider, self.ai_fallback_provider, self.ai_embedding_provider):
                raise ValueError("The 'fake' AI provider is for tests and local development only.")
            if self.storage_backend == "memory":
                raise ValueError("The in-memory storage backend cannot be used outside local/test.")
            if not self.supabase_url:
                raise ValueError("SUPABASE_URL is required outside local/test.")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
