"""Heading-aware chunking that keeps page numbers, section labels and character offsets for citations."""

from __future__ import annotations

import re
from dataclasses import dataclass

_HEADING = re.compile(r"^(#{1,6}\s+.+|[A-Z0-9][A-Z0-9 ,:'\-]{3,80}|(\d+(\.\d+)*)\s+[^\n]{2,80})$")
_SENTENCE = re.compile(r"(?<=[.!?।॥])\s+")


@dataclass(frozen=True, slots=True)
class Page:
    number: int | None
    text: str


@dataclass(frozen=True, slots=True)
class Chunk:
    index: int
    page_number: int | None
    section: str | None
    content: str
    token_count: int
    char_start: int
    char_end: int


def estimate_tokens(text: str) -> int:
    """Provider-neutral estimate. Indic scripts tokenise to more tokens per word than English, so take the
    larger of a word-based and a character-based estimate."""
    words = len(text.split())
    return max(int(words * 1.35), len(text) // 3) if text else 0


def _paragraphs(text: str) -> list[tuple[int, int, str]]:
    out = []
    pos = 0
    for block in re.split(r"\n\s*\n", text):
        start = text.find(block, pos)
        if start < 0:
            start = pos
        end = start + len(block)
        pos = end
        if block.strip():
            out.append((start, end, block.strip()))
    return out


def _split_long(text: str, max_tokens: int) -> list[str]:
    if estimate_tokens(text) <= max_tokens:
        return [text]
    pieces: list[str] = []
    buf = ""
    for sent in _SENTENCE.split(text):
        cand = f"{buf} {sent}".strip()
        if buf and estimate_tokens(cand) > max_tokens:
            pieces.append(buf)
            buf = sent
        else:
            buf = cand
        while estimate_tokens(buf) > max_tokens:  # single huge sentence: hard split by characters
            cut = max(1, len(buf) * max_tokens // max(estimate_tokens(buf), 1))
            pieces.append(buf[:cut])
            buf = buf[cut:]
    if buf:
        pieces.append(buf)
    return pieces


def chunk_pages(pages: list[Page], max_tokens: int = 512, overlap_tokens: int = 64) -> list[Chunk]:
    """Pack paragraphs into chunks of at most ~max_tokens, starting a new chunk at headings and page breaks.
    Each chunk after the first on a page begins with a short tail of the previous one for context."""
    chunks: list[Chunk] = []
    section: str | None = None
    overlap_chars = overlap_tokens * 3
    for page in pages:
        pieces: list[str] = []
        start_at: int | None = None
        end_at = 0
        carry = ""

        def emit(pieces: list[str], start_at: int | None, end_at: int, carry: str,
                 page: Page = page, section: str | None = section) -> str:
            body = "\n\n".join(pieces).strip()
            if not body:
                return carry
            content = f"{carry}\n\n{body}".strip() if carry else body
            chunks.append(Chunk(len(chunks), page.number, section, content, estimate_tokens(content),
                                start_at or 0, end_at))
            if not overlap_chars:
                return ""
            tail = body[-overlap_chars:]
            cut = tail.find(" ")  # start the overlap on a word boundary (never mid-word or mid-syllable)
            return tail[cut + 1:] if 0 <= cut < len(tail) - 1 else ""

        for p_start, p_end, para in _paragraphs(page.text):
            first_line = para.split("\n", 1)[0].strip()
            if len(para) < 100 and _HEADING.match(first_line):
                carry = emit(pieces, start_at, end_at, carry, page, section)
                pieces, start_at, carry = [], None, ""
                section = first_line.lstrip("#").strip()[:200]
            for piece in _split_long(para, max(16, max_tokens - overlap_tokens)):
                candidate = "\n\n".join([*pieces, piece])
                if pieces and estimate_tokens(candidate) + estimate_tokens(carry) > max_tokens:
                    carry = emit(pieces, start_at, end_at, carry, page, section)
                    pieces, start_at = [], None
                if start_at is None:
                    start_at = p_start
                pieces.append(piece)
                end_at = p_end
        emit(pieces, start_at, end_at, carry, page, section)
    return chunks
