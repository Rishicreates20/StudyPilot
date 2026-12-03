"""Object storage: Supabase Storage (private buckets, short-lived signed URLs) plus local-disk and in-memory
backends for development and tests. Paths are always namespaced `{user_id}/...`."""

from __future__ import annotations

import abc
import asyncio
import base64
import hashlib
import hmac
import json
import logging
import time
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import quote

import httpx

from app.core.config import Settings, get_settings
from app.core.errors import NotConfigured, UpstreamUnavailable


class StorageNotFound(Exception):
    pass


log = logging.getLogger("studypilot.storage")

@dataclass(slots=True)
class SignedUpload:
    url: str
    token: str | None
    path: str
    expires_in: int
    method: str = "PUT"


class Storage(abc.ABC):
    @abc.abstractmethod
    async def create_signed_upload(self, bucket: str, path: str) -> SignedUpload: ...

    @abc.abstractmethod
    async def signed_download_url(self, bucket: str, path: str, ttl: int, filename: str | None = None) -> str: ...

    @abc.abstractmethod
    async def upload(self, bucket: str, path: str, data: bytes, content_type: str) -> None: ...

    @abc.abstractmethod
    async def download(self, bucket: str, path: str) -> bytes: ...

    @abc.abstractmethod
    async def delete(self, bucket: str, paths: list[str]) -> None: ...


class SupabaseStorage(Storage):
    def __init__(self, settings: Settings) -> None:
        key = settings.supabase_service_role_key.get_secret_value()
        if not settings.supabase_url or not key:
            raise NotConfigured("Supabase Storage is not configured.", code="STORAGE_NOT_CONFIGURED")
        self.base = settings.supabase_url.rstrip("/") + "/storage/v1"
        if key.startswith("sb_publishable_"):
            log.error("SUPABASE_SERVICE_ROLE_KEY is a publishable key; storage needs the sb_secret_ key")
        self.headers = {"Authorization": f"Bearer {key}", "apikey": key}
        self.ttl = settings.signed_url_ttl_seconds

    async def _req(self, method: str, url: str, **kw) -> httpx.Response:  # type: ignore[no-untyped-def]
        try:
            async with httpx.AsyncClient(timeout=60) as c:
                resp = await c.request(method, url, headers={**self.headers, **kw.pop("headers", {})}, **kw)
        except httpx.HTTPError as exc:
            raise UpstreamUnavailable("File storage is unavailable. Try again shortly.",
                                      code="STORAGE_UNAVAILABLE") from exc
        if resp.status_code in (400, 404) and "not found" in resp.text.lower():
            raise StorageNotFound(url)
        if resp.status_code >= 400:
            # Storage error bodies carry a code and message (e.g. an RLS denial when the key isn't the secret
            # key), never the key itself.
            log.warning("storage %s %s -> %s %s", method, url.split("/storage/v1", 1)[-1].split("?", 1)[0],
                        resp.status_code, resp.text[:300])
            raise UpstreamUnavailable("File storage rejected the request.", code="STORAGE_ERROR",
                                      retryable=resp.status_code >= 500)
        return resp

    async def create_signed_upload(self, bucket: str, path: str) -> SignedUpload:
        resp = await self._req("POST", f"{self.base}/object/upload/sign/{bucket}/{quote(path)}")
        data = resp.json()
        url = data.get("url", "")
        full = url if url.startswith("http") else f"{self.base}{url}"
        token = data.get("token")
        if token is None and "token=" in full:
            token = full.split("token=", 1)[1]
        # Supabase signed upload URLs are valid for 2 hours.
        return SignedUpload(url=full, token=token, path=path, expires_in=7200)

    async def signed_download_url(self, bucket: str, path: str, ttl: int, filename: str | None = None) -> str:
        body: dict = {"expiresIn": ttl}
        resp = await self._req("POST", f"{self.base}/object/sign/{bucket}/{quote(path)}", json=body)
        signed = resp.json().get("signedURL") or resp.json().get("signedUrl")
        url = signed if signed.startswith("http") else f"{self.base}{signed}"
        if filename:
            url += ("&" if "?" in url else "?") + "download=" + quote(filename)
        return url

    async def upload(self, bucket: str, path: str, data: bytes, content_type: str) -> None:
        await self._req("POST", f"{self.base}/object/{bucket}/{quote(path)}", content=data,
                        headers={"Content-Type": content_type, "x-upsert": "true"})

    async def download(self, bucket: str, path: str) -> bytes:
        resp = await self._req("GET", f"{self.base}/object/authenticated/{bucket}/{quote(path)}")
        return resp.content

    async def delete(self, bucket: str, paths: list[str]) -> None:
        if paths:
            try:
                await self._req("DELETE", f"{self.base}/object/{bucket}", json={"prefixes": paths})
            except StorageNotFound:
                pass


class LocalStorage(Storage):
    """Development backend. Signed URLs are HMAC tokens served by /api/v1/local-storage/{token}."""

    def __init__(self, settings: Settings) -> None:
        self.root = Path(settings.storage_local_root).resolve()
        self.secret = (settings.supabase_jwt_secret.get_secret_value() or "local-dev-secret").encode()
        self.api_base = settings.public_api_base_url.rstrip("/") + settings.api_prefix

    def _path(self, bucket: str, path: str) -> Path:
        p = (self.root / bucket / path).resolve()
        if not str(p).startswith(str(self.root)):
            raise StorageNotFound(path)
        return p

    def sign(self, payload: dict) -> str:
        raw = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode()).decode()
        sig = hmac.new(self.secret, raw.encode(), hashlib.sha256).hexdigest()
        return f"{raw}.{sig}"

    def verify(self, token: str) -> dict:
        raw, _, sig = token.rpartition(".")
        good = hmac.new(self.secret, raw.encode(), hashlib.sha256).hexdigest()
        if not raw or not hmac.compare_digest(sig, good):
            raise StorageNotFound("bad token")
        payload = json.loads(base64.urlsafe_b64decode(raw.encode()))
        if payload["exp"] < time.time():
            raise StorageNotFound("expired")
        return payload

    async def create_signed_upload(self, bucket: str, path: str) -> SignedUpload:
        tok = self.sign({"b": bucket, "p": path, "op": "put", "exp": time.time() + 7200})
        return SignedUpload(url=f"{self.api_base}/local-storage/{tok}", token=tok, path=path, expires_in=7200)

    async def signed_download_url(self, bucket: str, path: str, ttl: int, filename: str | None = None) -> str:
        tok = self.sign({"b": bucket, "p": path, "op": "get", "exp": time.time() + ttl, "f": filename})
        return f"{self.api_base}/local-storage/{tok}"

    async def upload(self, bucket: str, path: str, data: bytes, content_type: str) -> None:
        p = self._path(bucket, path)
        await asyncio.to_thread(p.parent.mkdir, parents=True, exist_ok=True)
        await asyncio.to_thread(p.write_bytes, data)

    async def download(self, bucket: str, path: str) -> bytes:
        p = self._path(bucket, path)
        if not p.exists():
            raise StorageNotFound(path)
        return await asyncio.to_thread(p.read_bytes)

    async def delete(self, bucket: str, paths: list[str]) -> None:
        for path in paths:
            p = self._path(bucket, path)
            if p.exists():
                await asyncio.to_thread(p.unlink)


class MemoryStorage(LocalStorage):
    def __init__(self, settings: Settings) -> None:
        super().__init__(settings)
        self.objects: dict[tuple[str, str], bytes] = {}

    async def upload(self, bucket: str, path: str, data: bytes, content_type: str) -> None:
        self.objects[(bucket, path)] = data

    async def download(self, bucket: str, path: str) -> bytes:
        try:
            return self.objects[(bucket, path)]
        except KeyError as exc:
            raise StorageNotFound(path) from exc

    async def delete(self, bucket: str, paths: list[str]) -> None:
        for p in paths:
            self.objects.pop((bucket, p), None)


_storage: Storage | None = None


def get_storage() -> Storage:
    global _storage
    if _storage is None:
        s = get_settings()
        _storage = {"supabase": SupabaseStorage, "local": LocalStorage, "memory": MemoryStorage}[s.storage_backend](s)
    return _storage


def reset_storage() -> None:
    global _storage
    _storage = None
