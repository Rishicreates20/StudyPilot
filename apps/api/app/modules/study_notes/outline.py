"""Split a document's chunks into revision sections without an AI call, so the study view opens instantly.

Sections follow the document's own headings where it has them and stay roughly even in size; each section's notes
are written later, when the learner opens it."""

from __future__ import annotations

import math
from dataclasses import dataclass

MAX_SECTIONS = 12
MIN_TARGET_TOKENS = 1500
SOURCE_CHAR_CAP = 24000


@dataclass(frozen=True, slots=True)
class ChunkRef:
    index: int
    page: int | None
    section: str | None
    tokens: int


def build_outline(chunks: list[ChunkRef]) -> list[dict]:
    if not chunks:
        return []
    total = sum(max(c.tokens, 1) for c in chunks)
    target = max(MIN_TARGET_TOKENS, math.ceil(total / MAX_SECTIONS))
    groups: list[list[ChunkRef]] = []
    cur: list[ChunkRef] = []
    size = 0
    for c in chunks:
        new_heading = bool(cur) and c.section is not None and c.section != cur[-1].section
        if cur and (size >= target or (new_heading and size >= target * 0.5)):
            groups.append(cur)
            cur, size = [], 0
        cur.append(c)
        size += max(c.tokens, 1)
    if cur:
        # A tiny tail reads better as part of the previous section.
        if groups and size < target * 0.25:
            groups[-1].extend(cur)
        else:
            groups.append(cur)
    while len(groups) > MAX_SECTIONS:  # merge the smallest neighbouring pair
        sizes = [sum(c.tokens for c in g) for g in groups]
        i = min(range(len(groups) - 1), key=lambda k: sizes[k] + sizes[k + 1])
        groups[i:i + 2] = [groups[i] + groups[i + 1]]

    out: list[dict] = []
    seen: dict[str, int] = {}
    for n, g in enumerate(groups, start=1):
        heading = next((c.section for c in g if c.section), None)
        title = (heading or f"Part {n}").strip()[:160]
        seen[title] = seen.get(title, 0) + 1
        if seen[title] > 1:
            title = f"{title} (part {seen[title]})"
        pages = [c.page for c in g if c.page is not None]
        out.append({"id": f"s{n}", "title": title, "chunk_from": g[0].index, "chunk_to": g[-1].index,
                    "first_page": min(pages) if pages else None, "last_page": max(pages) if pages else None,
                    "auto_title": heading is None})
    return out


def section_source(rows: list[tuple[int | None, str]], *, mark_pages: bool) -> str:
    """Join a section's chunks, marking page changes as [p.N] so the model can cite pages."""
    parts: list[str] = []
    last: int | None = None
    for page, content in rows:
        if mark_pages and page is not None and page != last:
            parts.append(f"[p.{page}]")
            last = page
        parts.append(content.strip())
    text = "\n\n".join(p for p in parts if p)
    return text if len(text) <= SOURCE_CHAR_CAP else text[:SOURCE_CHAR_CAP] + "\n[…section text shortened]"
