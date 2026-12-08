"""Where a document's files live in the private documents bucket.

    {user}/{doc}/{filename}              the original upload (small files)
    {user}/{doc}/{filename}.part001...   the original in byte ranges (files above UPLOAD_PART_BYTES)
    {user}/{doc}/ocr/manifest.json       scanned PDFs: page plan and text from pages that had text
    {user}/{doc}/ocr/b001.pdf, b001.json one batch of scanned pages, and the text read from it
"""

from __future__ import annotations

from collections.abc import Mapping
from pathlib import PurePosixPath
from typing import Any

from app.core.config import get_settings
from app.services.storage import get_storage


def part_paths(storage_path: str, meta: Mapping[str, Any] | None) -> list[str]:
    n = int((meta or {}).get("parts") or 0)
    return [f"{storage_path}.part{i:03d}" for i in range(1, n + 1)] if n > 1 else [storage_path]


def ocr_path(storage_path: str, name: str) -> str:
    return str(PurePosixPath(storage_path).parent / "ocr" / name)


def batch_names(i: int) -> tuple[str, str]:
    return f"b{i + 1:03d}.pdf", f"b{i + 1:03d}.json"


def stored_paths(storage_path: str | None, meta: Mapping[str, Any] | None) -> list[str]:
    """Every object a document may own, for deletion."""
    if not storage_path:
        return []
    paths = part_paths(storage_path, meta)
    batches = int(((meta or {}).get("ocr") or {}).get("batches") or 0)
    if batches:
        paths.append(ocr_path(storage_path, "manifest.json"))
        for i in range(batches):
            paths += [ocr_path(storage_path, n) for n in batch_names(i)]
    return paths


async def download_original(storage_path: str, meta: Mapping[str, Any] | None) -> bytes:
    """The uploaded file, joined from its parts when it was uploaded in parts."""
    storage, bucket = get_storage(), get_settings().storage_bucket_documents
    chunks = [await storage.download(bucket, p) for p in part_paths(storage_path, meta)]
    return b"".join(chunks)
