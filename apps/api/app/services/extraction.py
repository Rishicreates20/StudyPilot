"""Text extraction for study sources: PDF (per page), DOCX, plain text/markdown, images (OCR through the
configured vision-capable model), YouTube transcripts and web pages."""

from __future__ import annotations

import asyncio
import io
import logging
import re
from dataclasses import dataclass, field
from html.parser import HTMLParser
from urllib.parse import parse_qs, urlsplit

from app.services.chunking import Page

log = logging.getLogger("studypilot.extraction")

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
    empty_pages = [p.number for p in pages if len(p.text) < 20]
    # The ingest job sends text-less (scanned) pages to the vision model in batches; see plan_ocr.
    return Extracted([p for p in pages if p.text], page_count=total, partial=bool(empty_pages),
                     metadata={"pages_without_text": len(empty_pages), "empty_pages": empty_pages})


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


def pages_to_ocr(extracted: Extracted) -> list[int]:
    """Text-less pages worth sending to the vision model: every page of a scan, or the scanned pages of a mixed
    PDF. A typed PDF with a few blank separator pages keeps those pages unread rather than spending AI on them."""
    empty = list(extracted.metadata.get("empty_pages") or [])
    total = extracted.page_count or 0
    if not empty or not total:
        return []
    return empty if len(empty) == total or len(empty) / total >= 0.25 else []


def check_ocr_allowed(n_pages: int) -> None:
    from app.core.config import get_settings

    settings = get_settings()
    if not settings.scanned_pdf_ocr_enabled:
        raise ExtractionError("NO_TEXT_FOUND", NO_PDF_TEXT)
    if n_pages > settings.scanned_pdf_ocr_max_pages:
        raise ExtractionError(
            "SCAN_TOO_LARGE",
            f"This PDF has {n_pages} scanned pages, and we can read up to {settings.scanned_pdf_ocr_max_pages} "
            "at a time. Split it into smaller parts, or export it with selectable text.")


def split_pdf(data: bytes, page_numbers: list[int], max_pages: int, max_bytes: int) -> list[tuple[list[int], bytes]]:
    """Cut the given pages (1-based) into small PDFs of at most max_pages pages, halving a batch that comes out
    bigger than max_bytes. A single page bigger than max_bytes is kept on its own."""
    from pypdf import PdfReader, PdfWriter

    reader = PdfReader(io.BytesIO(data))

    def build(nums: list[int]) -> bytes:
        w = PdfWriter()
        for n in nums:
            w.add_page(reader.pages[n - 1])
        buf = io.BytesIO()
        w.write(buf)
        return buf.getvalue()

    out: list[tuple[list[int], bytes]] = []
    todo = [page_numbers[i: i + max(1, max_pages)] for i in range(0, len(page_numbers), max(1, max_pages))]
    while todo:
        nums = todo.pop(0)
        blob = build(nums)
        if len(blob) > max_bytes and len(nums) > 1:
            half = len(nums) // 2
            todo[:0] = [nums[:half], nums[half:]]
            continue
        out.append((nums, blob))
    return out


OCR_MAX_SIDE = 1600  # px: plenty for printed notes, and a ~150 KB JPEG uploads and reads far faster than a 3 MB scan


def _dominant_jpeg(page) -> tuple[bytes, int] | None:
    """The JPEG that covers a scanned page (scanner apps save one big photo per page), and the page rotation."""
    from pypdf.generic import IndirectObject

    res = page.get("/Resources")
    res = res.get_object() if isinstance(res, IndirectObject) else res
    xobjs = (res or {}).get("/XObject")
    if not xobjs:
        return None
    images = []
    for ref in xobjs.get_object().values():
        obj = ref.get_object()
        if obj.get("/Subtype") != "/Image":
            continue
        images.append((int(obj.get("/Width", 0)) * int(obj.get("/Height", 0)), obj))
    if not images:
        return None
    images.sort(key=lambda x: x[0], reverse=True)
    area, obj = images[0]
    filters = obj.get("/Filter")
    filters = [filters] if not isinstance(filters, list) else list(filters)
    if area < 300_000 or area < 0.8 * sum(a for a, _ in images) or [str(f) for f in filters] != ["/DCTDecode"]:
        return None
    return obj._data, int(page.get("/Rotate", 0) or 0)


def page_payloads(data: bytes) -> list[tuple[bytes, str]]:
    """One small upload per page of a scanned PDF: a downscaled JPEG when the page is a single scan photo,
    otherwise that page alone as a PDF."""
    from pypdf import PdfReader, PdfWriter

    reader = PdfReader(io.BytesIO(data))
    out: list[tuple[bytes, str]] = []
    for page in reader.pages:
        try:
            found = _dominant_jpeg(page)
            if found:
                out.append((_shrink_jpeg(*found), "image/jpeg"))
                continue
        except Exception:  # noqa: BLE001  (odd image encodings fall back to the page as a PDF)
            pass
        w = PdfWriter()
        w.add_page(page)
        buf = io.BytesIO()
        w.write(buf)
        out.append((buf.getvalue(), "application/pdf"))
    return out


def _shrink_jpeg(jpeg: bytes, rotate: int = 0) -> bytes:
    from PIL import Image

    im = Image.open(io.BytesIO(jpeg))
    im.draft("RGB", (OCR_MAX_SIDE, OCR_MAX_SIDE))  # decode at 1/2, 1/4 or 1/8 scale: fast even for 12 MP scans
    im = im.convert("RGB")
    im.thumbnail((OCR_MAX_SIDE, OCR_MAX_SIDE))
    if rotate % 360:
        im = im.rotate(-rotate, expand=True)
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=80, optimize=True)
    return buf.getvalue()


async def ocr_page(data: bytes, mime_type: str) -> str:
    """Read one scanned page. When the model won't copy a printed page word for word (RECITATION), ask it for
    complete study notes of the page instead; a page it still can't read comes back empty."""
    from app.ai.provider import PAGE_NOTES_PROMPT, PAGE_OCR_PROMPT, ProviderError, get_llm
    from app.core.config import get_settings

    llm, model = get_llm(), get_settings().ai_text_model
    try:
        res = await llm.extract_image_text(data, mime_type, model, prompt=PAGE_OCR_PROMPT)
    except ProviderError as exc:
        if exc.code not in ("RECITATION", "EMPTY_OUTPUT"):
            raise
        try:
            res = await llm.extract_image_text(data, mime_type, model, prompt=PAGE_NOTES_PROMPT)
        except ProviderError as again:
            if again.code in ("RECITATION", "EMPTY_OUTPUT"):
                return ""
            raise
    text = clean_text(res.text)
    return "\n\n".join(p.text for p in split_ocr_pages(text))  # drop any '=== Page N ===' marker it added


async def ocr_pages(data: bytes, page_numbers: list[int], done: dict[int, str],
                    concurrency: int) -> tuple[dict[int, str], list[Exception]]:
    """Read the pages of one batch PDF, several at a time. Pages in `done` are skipped (read on an earlier
    attempt). Returns every page read so far and the errors of the pages that failed."""
    from app.ai.provider import ProviderError

    payloads = await asyncio.to_thread(page_payloads, data)
    sem = asyncio.Semaphore(max(1, concurrency))
    results = dict(done)
    errors: list[Exception] = []

    async def one(number: int, payload: tuple[bytes, str]) -> None:
        async with sem:
            try:
                results[number] = await ocr_page(*payload)
            except ProviderError as exc:
                errors.append(exc)

    await asyncio.gather(*(one(n, p) for n, p in zip(page_numbers, payloads, strict=False) if n not in done))
    return results, errors


async def extract_file(source_type: str, data: bytes, mime_type: str) -> Extracted:
    if source_type == "pdf":
        return await asyncio.to_thread(_extract_pdf, data)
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


TRANSCRIPT_REFUSED = "YouTube wouldn't give us this video's transcript, so we saved it as a link."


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
        # The message can hold the whole response, so log only the type: it tells a block from an outage.
        log.warning("youtube transcript fetch failed: %s", name)
        if name in ("RequestBlocked", "IpBlocked", "PoTokenRequired", "AgeRestricted"):
            # YouTube often refuses servers. Trying again a few seconds later gets the same answer.
            raise ExtractionError("TRANSCRIPT_BLOCKED", TRANSCRIPT_REFUSED) from exc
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
