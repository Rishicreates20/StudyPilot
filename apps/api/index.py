"""Serverless entrypoint (Vercel's FastAPI runtime looks for an `app` in index.py). Set JOBS_INLINE=true there,
because no worker process runs; see README "Deploying to Vercel"."""

from app.main import app

__all__ = ["app"]
