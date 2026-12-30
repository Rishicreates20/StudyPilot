"""StudyPilot API: FastAPI application factory, lifespan, CORS, error handlers and health probes."""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app.core.config import get_settings
from app.core.context import RequestContextMiddleware
from app.core.database import dispose_engine, get_engine
from app.core.errors import error_response, install_error_handlers
from app.core.observability import init_sentry
from app.core.redis import close_redis, get_redis
from app.modules.analytics.router import router as analytics_router
from app.modules.assessments.router import router as assessments_router
from app.modules.documents.router import local_storage_router
from app.modules.documents.router import router as documents_router
from app.modules.early_access.router import router as early_access_router
from app.modules.engagement.router import router as engagement_router
from app.modules.exports.router import router as exports_router
from app.modules.flashcards.router import router as flashcards_router
from app.modules.goals.router import router as goals_router
from app.modules.groups.router import router as groups_router
from app.modules.history.router import router as history_router
from app.modules.jobs.router import router as jobs_router
from app.modules.lessons.router import router as lessons_router
from app.modules.mastery.router import router as mastery_router
from app.modules.notifications.router import router as notifications_router
from app.modules.playlists.router import router as playlists_router
from app.modules.practice.router import router as practice_router
from app.modules.profiles.router import router as profiles_router
from app.modules.rag.router import router as rag_router
from app.modules.resources.admin import router as moderation_router
from app.modules.resources.router import router as resources_router
from app.modules.roadmaps.router import router as roadmaps_router
from app.modules.study_notes.router import router as study_notes_router
from app.modules.syllabus.router import router as syllabus_router
from app.modules.today.router import router as today_router
from app.modules.tutor.router import router as tutor_router
from app.schemas.common import ErrorEnvelope

log = logging.getLogger("studypilot")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    logging.basicConfig(level=settings.log_level, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    get_engine()
    log.info("StudyPilot API starting (env=%s, ai=%s, storage=%s)", settings.environment, settings.ai_provider,
             settings.storage_backend)
    yield
    await close_redis()
    await dispose_engine()


def create_app() -> FastAPI:
    settings = get_settings()
    init_sentry()  # no-op without SENTRY_DSN
    app = FastAPI(
        title="StudyPilot API",
        version="1.0.0",
        summary="Your Goals. Your Roadmap. Your Progress.",
        description=(
            "Backend for StudyPilot. Authenticate with a Supabase access token (`Authorization: Bearer <jwt>`). "
            "Errors use a standard envelope with `error.code`, `error.correlation_id` and `error.retryable`. "
            "Long-running work returns 202 with a job to poll at `/api/v1/jobs/{job_id}`."
        ),
        lifespan=lifespan,
        docs_url="/docs" if not settings.is_production else None,
        redoc_url=None,
        responses={
            401: {"model": ErrorEnvelope, "description": "Missing or invalid session"},
            422: {"model": ErrorEnvelope, "description": "Validation failed"},
            429: {"model": ErrorEnvelope, "description": "Rate limited"},
        },
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Idempotency-Key", "X-Request-ID", "X-StudyPilot-Preview"],
        expose_headers=["X-Request-ID", "Retry-After"],
    )
    app.add_middleware(RequestContextMiddleware)
    install_error_handlers(app)

    @app.exception_handler(IntegrityError)
    async def _integrity(_, exc: IntegrityError) -> JSONResponse:  # type: ignore[no-untyped-def]
        log.info("integrity error: %s", exc.orig)
        return error_response(409, "CONFLICT", "This change conflicts with existing data. Refresh and try again.",
                              retryable=True)

    for r in (profiles_router, goals_router, roadmaps_router, lessons_router, documents_router, rag_router,
              assessments_router, mastery_router, flashcards_router, analytics_router, resources_router,
              exports_router, jobs_router, notifications_router, moderation_router, engagement_router,
              playlists_router, syllabus_router, groups_router, early_access_router, today_router, study_notes_router,
              history_router, practice_router, tutor_router):
        app.include_router(r, prefix=settings.api_prefix)
    if settings.storage_backend in ("local", "memory"):
        app.include_router(local_storage_router, prefix=settings.api_prefix)

    @app.get("/healthz", tags=["health"])
    async def healthz() -> dict:
        """Liveness: the process is up."""
        return {"status": "ok"}

    @app.get("/readyz", tags=["health"])
    async def readyz() -> JSONResponse:
        """Readiness: database (with pgvector and the expected embedding size) and Redis, if configured."""
        checks: dict[str, str] = {}
        ok = True
        try:
            async with get_engine().connect() as conn:
                dims = (await conn.execute(text(
                    "select atttypmod from pg_attribute where attrelid = 'public.document_chunks'::regclass "
                    "and attname = 'embedding'"))).scalar()
            checks["database"] = "ok"
            if dims != settings.embedding_dimensions:
                checks["embedding_dimensions"] = f"mismatch: column={dims} config={settings.embedding_dimensions}"
                ok = False
        except Exception as exc:  # noqa: BLE001
            checks["database"] = f"error: {type(exc).__name__}"
            ok = False
        redis = get_redis()
        if redis is not None:
            try:
                await redis.ping()
                checks["redis"] = "ok"
            except Exception as exc:  # noqa: BLE001
                checks["redis"] = f"error: {type(exc).__name__}"
                ok = False
        return JSONResponse({"status": "ok" if ok else "degraded", "checks": checks}, status_code=200 if ok else 503)

    return app


app = create_app()
