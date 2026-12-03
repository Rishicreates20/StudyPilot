"""Text extraction for study sources: PDF (per page), DOCX, plain text/markdown, images (OCR through the
configured vision-capable model), YouTube transcripts and web pages."""

from __future__ import annotations

import asyncio
import io
import re
from dataclasses import dataclass, field
from html.parser import HTMLParser
from urllib.parse import parse_qs, urlsplit

from app.services.chunking import Page

ALLOWED_MIME: dict[str, str] = {
    "application/pdf": "pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "text/plain": "text",
    "text/markdown": "markdown",
    "image/png": "image",
    "image/jpeg": "image",
    "image/webp": "image",
}
EXTENSIONS: dict[str, set[str]] = {
    "pdf": {".pdf"}, "docx": {".docx"}, "text": {".txt"}, "markdown": {".md", ".markdown"},
    "image": {".png", ".jpg", ".jpeg", ".webp"},
}


class ExtractionError(Exception):
    def __init__(self, code: str, message: str, *, retryable: bool = False) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.retryable = retryable


@dataclass(slots=True)
class Extracted:
    pages: list[Page]
    page_count: int | None = None
    partial: bool = False
    metadata: dict = field(default_factory=dict)


_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def clean_text(text: str) -> str:
    """Drop NUL and other control characters (pypdf emits \\x00 for some fonts). Postgres text columns reject
    NUL, so one stray byte would otherwise fail the whole source."""
    return _CONTROL.sub("", text)


def sniff_matches(source_type: str, head: bytes) -> bool:
    """Verify the file signature matches the declared type."""
    if source_type == "pdf":
        return head.startswith(b"%PDF-")
    if source_type == "docx":
        return head.startswith(b"PK\x03\x04")
    if source_type == "image":
        return (head.startswith(b"\x89PNG\r\n\x1a\n") or head.startswith(b"\xff\xd8\xff")
                or (head[:4] == b"RIFF" and head[8:12] == b"WEBP"))
    if source_type in ("text", "markdown"):
        try:
            head.decode("utf-8")
            return b"\x00" not in head
        except UnicodeDecodeError:
            # A multi-byte character may be cut at the sniff boundary.
            try:
                head[:-3].decode("utf-8")
                return True
            except UnicodeDecodeError:
                return False
    return False


def _extract_pdf(data: bytes) -> Extracted:
    from pypdf import PdfReader
    from pypdf.errors import PdfReadError

    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            raise ExtractionError("PDF_ENCRYPTED", "This PDF is password-protected. Upload an unlocked copy.")
        pages = []
        empty = 0
        for i, page in enumerate(reader.pages, start=1):
            text = (page.extract_text() or "").strip()
            if len(text) < 20:
                empty += 1
            pages.append(Page(i, text))
    except PdfReadError as exc:
        raise ExtractionError("PDF_UNREADABLE", "We couldn't read this PDF. It may be damaged.") from exc
    total = len(pages)
    if total and empty == total:
        # Scanned notes: extract_file hands these to the vision model (see _ocr_pdf).
        return Extracted([], page_count=total, metadata={"scanned": True})
    return Extracted([p for p in pages if p.text], page_count=total, partial=empty > 0,
                     metadata={"pages_without_text": empty})


def _extract_docx(data: bytes) -> Extracted:
    import docx  # python-docx

    try:
        d = docx.Document(io.BytesIO(data))
    except Exception as exc:  # noqa: BLE001
        raise ExtractionError("DOCX_UNREADABLE", "We couldn't read this Word document.") from exc
    parts = []
    for p in d.paragraphs:
        t = p.text.strip()
        if not t:
            continue
        style = (p.style.name or "").lower() if p.style is not None else ""
        parts.append(f"# {t}" if style.startswith("heading") else t)
    for table in d.tables:
        for row in table.rows:
            parts.append(" | ".join(c.text.strip() for c in row.cells))
    return Extracted([Page(None, "\n\n".join(parts))], page_count=None)


def _extract_text(data: bytes) -> Extracted:
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ExtractionError("ENCODING_UNSUPPORTED", "Save the text as UTF-8 and upload it again.") from exc
    return Extracted([Page(None, text)])


_PAGE_MARK = re.compile(r"^=+\s*Page\s+(\d+)\s*=+\s*$", re.IGNORECASE | re.MULTILINE)
NO_PDF_TEXT = ("This PDF has no selectable text (it may be scanned). Upload page photos instead so we can read them.")


def split_ocr_pages(text: str) -> list[Page]:
    """Split vision-model output on '=== Page N ===' markers; text without markers is one page."""
    marks = list(_PAGE_MARK.finditer(text))
    if not marks:
        return [Page(1, text.strip())] if text.strip() else []
    pages = []
    for i, m in enumerate(marks):
        body = text[m.end(): marks[i + 1].start() if i + 1 < len(marks) else len(text)].strip()
        if body:
            pages.append(Page(int(m.group(1)), body))
    return pages


async def _ocr_pdf(data: bytes, page_count: int | None) -> Extracted:
    """Read a scanned PDF with the configured vision model. Only text-less PDFs get here, so normal typed PDFs
    never spend AI credits. Capped by size and page count to keep the call inside the request budget."""
    from app.ai.provider import PDF_OCR_PROMPT, ProviderError, get_llm
    from app.core.config import get_settings

    settings = get_settings()
    if not settings.scanned_pdf_ocr_enabled:
        raise ExtractionError("NO_TEXT_FOUND", NO_PDF_TEXT)
    if len(data) > settings.scanned_pdf_ocr_max_bytes or (page_count or 0) > settings.scanned_pdf_ocr_max_pages:
        raise ExtractionError(
            "SCAN_TOO_LARGE",
            f"This PDF is scanned, and we can read scanned PDFs up to {settings.scanned_pdf_ocr_max_pages} pages "
            f"and {settings.scanned_pdf_ocr_max_bytes // (1024 * 1024)} MB. Split it into smaller parts, or "
            "export it with selectable text.")
    try:
        res = await get_llm().extract_image_text(data, "application/pdf", settings.ai_text_model,
                                                 prompt=PDF_OCR_PROMPT)
    except ProviderError as exc:
        if exc.code == "OCR_UNSUPPORTED":
            raise ExtractionError("NO_TEXT_FOUND", NO_PDF_TEXT) from exc
        raise ExtractionError("OCR_FAILED", "We couldn't read the text in this scanned PDF.",
                              retryable=exc.retryable) from exc
    pages = split_ocr_pages(res.text)
    if sum(len(p.text) for p in pages) < 20:
        raise ExtractionError("NO_TEXT_FOUND", "We couldn't find readable text in this scanned PDF.")
    return Extracted(pages, page_count=page_count, metadata={"ocr": res.provider, "scanned": True})


async def extract_file(source_type: str, data: bytes, mime_type: str) -> Extracted:
    if source_type == "pdf":
        extracted = await asyncio.to_thread(_extract_pdf, data)
        if extracted.metadata.get("scanned"):
            return await _ocr_pdf(data, extracted.page_count)
        return extracted
    if source_type == "docx":
        return await asyncio.to_thread(_extract_docx, data)
    if source_type in ("text", "markdown"):
        return _extract_text(data)
    if source_type == "image":
        from app.ai.provider import ProviderError, get_llm
        from app.core.config import get_settings

        try:
            res = await get_llm().extract_image_text(data, mime_type, get_settings().ai_text_model)
        except ProviderError as exc:
            raise ExtractionError("OCR_FAILED", "We couldn't read the text in this image.",
                                  retryable=exc.retryable) from exc
        if len(res.text.strip()) < 3:
            raise ExtractionError("NO_TEXT_FOUND", "We couldn't find readable text in this image.")
        return Extracted([Page(1, res.text.strip())], page_count=1, metadata={"ocr": res.provider})
    raise ExtractionError("UNSUPPORTED_TYPE", "This file type isn't supported.")


# ---------------------------------------------------------------------------------------------- YouTube
_YT_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")
YOUTUBE_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "www.youtu.be",
                 "music.youtube.com"}


def youtube_video_id(url: str) -> str | None:
    try:
        parts = urlsplit(url.strip())
    except ValueError:
        return None
    host = (parts.hostname or "").lower()
    if parts.scheme not in ("http", "https") or host not in YOUTUBE_HOSTS:
        return None
    vid = None
    if host.endswith("youtu.be"):
        vid = parts.path.strip("/").split("/")[0]
    elif parts.path == "/watch":
        vid = (parse_qs(parts.query).get("v") or [None])[0]
    elif parts.path.startswith(("/shorts/", "/embed/", "/live/", "/v/")):
        vid = parts.path.split("/")[2] if len(parts.path.split("/")) > 2 else None
    return vid if vid and _YT_ID.match(vid) else None


def _fetch_transcript(video_id: str, languages: list[str]) -> list[tuple[float, str]]:
    from youtube_transcript_api import YouTubeTranscriptApi

    api = YouTubeTranscriptApi()
    fetched = api.fetch(video_id, languages=languages)
    return [(float(s.start), s.text) for s in fetched]


def _fmt_ts(seconds: float) -> str:
    s = int(seconds)
    return f"{s // 3600}:{s % 3600 // 60:02d}:{s % 60:02d}" if s >= 3600 else f"{s // 60}:{s % 60:02d}"


async def extract_youtube(video_id: str, language: str | None) -> Extracted:
    langs = [language] if language else []
    langs += [x for x in ("en", "hi", "or") if x not in langs]
    try:
        snippets = await asyncio.to_thread(_fetch_transcript, video_id, langs)
    except Exception as exc:  # noqa: BLE001 - library raises many specific types
        name = type(exc).__name__
        if name in ("TranscriptsDisabled", "NoTranscriptFound", "VideoUnavailable", "VideoUnplayable"):
            raise ExtractionError("TRANSCRIPT_UNAVAILABLE",
                                  "This video has no transcript we can read, so we saved it as a link.") from exc
        raise ExtractionError("TRANSCRIPT_FETCH_FAILED", "We couldn't load this video's transcript.",
                              retryable=True) from exc
    # Group into ~2 minute windows; the "page" is the window start in seconds so citations can deep-link.
    pages: list[Page] = []
    window_start, buf = None, []
    for start, text in snippets:
        if window_start is None:
            window_start = start
        buf.append(text.replace("\n", " "))
        if start - window_start >= 120:
            pages.append(Page(int(window_start), f"[{_fmt_ts(window_start)}] " + " ".join(buf)))
            window_start, buf = None, []
    if buf and window_start is not None:
        pages.append(Page(int(window_start), f"[{_fmt_ts(window_start)}] " + " ".join(buf)))
    if not pages:
        raise ExtractionError("TRANSCRIPT_UNAVAILABLE", "This video's transcript is empty.")
    return Extracted(pages, metadata={"page_unit": "seconds", "video_id": video_id})


# ---------------------------------------------------------------------------------------------- web pages
class _TextHTML(HTMLParser):
    SKIP = {"script", "style", "noscript", "svg", "nav", "footer", "header", "form", "aside"}
    BLOCK = {"p", "div", "li", "br", "section", "article", "tr", "h1", "h2", "h3", "h4", "h5", "h6", "pre"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.skip = 0
        self.title = ""
        self._in_title = False

    def handle_starttag(self, tag, attrs):  # type: ignore[no-untyped-def]
        if tag in self.SKIP:
            self.skip += 1
        if tag == "title":
            self._in_title = True
        if tag in ("h1", "h2", "h3"):
            self.parts.append("\n\n# ")
        elif tag in self.BLOCK:
            self.parts.append("\n\n")

    def handle_endtag(self, tag):  # type: ignore[no-untyped-def]
        if tag in self.SKIP and self.skip:
            self.skip -= 1
        if tag == "title":
            self._in_title = False

    def handle_data(self, data):  # type: ignore[no-untyped-def]
        if self._in_title:
            self.title += data
        elif not self.skip:
            self.parts.append(data)


def html_to_text(html: str) -> tuple[str, str]:
    p = _TextHTML()
    p.feed(html)
    text = re.sub(r"[ \t]+", " ", "".join(p.parts))
    text = re.sub(r"\n\s*\n\s*(\n\s*)+", "\n\n", text).strip()
    return p.title.strip(), text


async def extract_url(url: str, max_bytes: int) -> Extracted:
    from app.services.net import safe_fetch

    page = await safe_fetch(url, max_bytes)
    ctype = page.content_type.split(";")[0].strip().lower()
    if ctype == "application/pdf":
        return await asyncio.to_thread(_extract_pdf, page.body)
    if ctype not in ("text/html", "application/xhtml+xml", "text/plain", ""):
        raise ExtractionError("UNSUPPORTED_TYPE", "This link isn't a web page or PDF we can read.")
    charset = "utf-8"
    m = re.search(r"charset=([\w\-]+)", page.content_type, re.I)
    if m:
        charset = m.group(1)
    raw = page.body.decode(charset, errors="replace")
    title, text = html_to_text(raw) if ctype != "text/plain" else ("", raw)
    if len(text) < 50:
        raise ExtractionError("NO_TEXT_FOUND", "We couldn't find readable text on this page.")
    return Extracted([Page(None, text)], metadata={"page_title": title[:300], "final_url": page.url})
