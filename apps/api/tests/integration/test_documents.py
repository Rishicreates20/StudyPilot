import pytest

from app.services.exporter import ExportDoc, to_pdf
from tests.conftest import drain_jobs

pytestmark = pytest.mark.db


def _pdf(text: str) -> bytes:
    d = ExportDoc("Notes")
    d.p(text)
    return to_pdf(d)


async def test_signed_upload_flow_and_rag(make_user):
    u = make_user()
    data = _pdf("Mitochondria are the powerhouse of the cell. They produce ATP through cellular respiration.")
    r = await u.post("/api/v1/documents/upload", json={"filename": "biology.pdf", "mime_type": "application/pdf",
                                                       "size_bytes": len(data), "title": "Biology ch. 3"})
    assert r.status_code == 201, r.text
    doc, upload = r.json()["document"], r.json()["upload"]
    assert doc["status"] == "awaiting_upload" and upload["method"] == "PUT"
    put = await u.client.put(upload["url"].replace("http://localhost:8000", ""), content=data,
                             headers={"content-type": "application/pdf"})
    assert put.status_code == 200
    r = await u.post(f"/api/v1/documents/{doc['id']}/complete")
    assert r.status_code == 202 and r.json()["document"]["status"] == "queued"
    assert (await u.post(f"/api/v1/documents/{doc['id']}/complete")).status_code == 409
    assert await drain_jobs() == ["completed"]
    st = (await u.get(f"/api/v1/documents/{doc['id']}/status")).json()
    assert st["status"] == "ready" and st["chunk_count"] >= 1 and st["progress"] == 100

    r = await u.post("/api/v1/ai/ask", json={"question": "What do mitochondria produce?",
                                             "document_ids": [doc["id"]]})
    assert r.status_code == 200, r.text
    ans = r.json()
    assert ans["grounded"] is True
    c = ans["citations"][0]
    assert c["document_id"] == doc["id"] and c["page_number"] == 1 and c["page_unit"] == "page"
    assert "Mitochondria" in c["snippet"]

    dl = (await u.get(f"/api/v1/documents/{doc['id']}/download")).json()
    assert dl["expires_in"] > 0
    assert (await u.delete(f"/api/v1/documents/{doc['id']}")).status_code == 204
    assert (await u.get(f"/api/v1/documents/{doc['id']}")).status_code == 404


async def test_text_note_hindi_and_quiz_from_document(make_user):
    u = make_user()
    text = "प्रकाश संश्लेषण वह प्रक्रिया है जिसमें पौधे सूर्य के प्रकाश से भोजन बनाते हैं। " * 5
    r = await u.post("/api/v1/documents/text", json={"title": "जीव विज्ञान", "text": text, "language": "hi"})
    assert r.status_code == 202, r.text
    doc_id = r.json()["document"]["id"]
    await drain_jobs()
    doc = (await u.get(f"/api/v1/documents/{doc_id}")).json()
    assert doc["status"] == "ready" and doc["title"] == "जीव विज्ञान"
    r = await u.post("/api/v1/assessments/generate", json={"document_ids": [doc_id], "question_count": 2,
                                                           "language": "hi"})
    assert r.status_code == 201, r.text
    assert r.json()["language"] == "hi" and r.json()["topic_id"] is None
    lst = (await u.get("/api/v1/documents", params={"kind": "note"})).json()
    assert [d["id"] for d in lst["items"]] == [doc_id]


async def test_multipart_upload_validation(make_user):
    u = make_user()
    ok = await u.post("/api/v1/documents/file", files={"file": ("a.pdf", _pdf("hello world " * 20), "application/pdf")},
                      data={"kind": "assignment", "due_date": "2027-01-15"})
    assert ok.status_code == 202, ok.text
    assert ok.json()["document"]["kind"] == "assignment" and ok.json()["document"]["due_date"] == "2027-01-15"
    exe = await u.post("/api/v1/documents/file", files={"file": ("x.exe", b"MZ\x90\x00", "application/x-msdownload")})
    assert exe.status_code == 415 and exe.json()["error"]["code"] == "UNSUPPORTED_FILE_TYPE"
    fake = await u.post("/api/v1/documents/file", files={"file": ("x.pdf", b"not really a pdf", "application/pdf")})
    assert fake.status_code == 415 and fake.json()["error"]["code"] == "FILE_SIGNATURE_MISMATCH"
    mism = await u.post("/api/v1/documents/upload", json={"filename": "x.exe", "mime_type": "application/pdf",
                                                          "size_bytes": 10})
    assert mism.status_code == 415
    big = await u.post("/api/v1/documents/upload", json={"filename": "x.pdf", "mime_type": "application/pdf",
                                                         "size_bytes": 101 * 1024 * 1024})
    assert big.status_code == 413
    await drain_jobs()


def _scanned_pdf(pages: int = 1) -> bytes:
    from fpdf import FPDF

    pdf = FPDF()
    for _ in range(pages):
        pdf.add_page()
        pdf.rect(10, 10, 50, 50)  # a page with no text at all, like a scan
    return bytes(pdf.output())


async def test_scanned_pdf_is_read_by_the_vision_model(make_user):
    u = make_user()
    r = await u_post_file(u, _scanned_pdf())
    assert r[0] == "ready", r[1]
    assert r[1]["chunk_count"] >= 1 and r[1]["page_count"] == 1


async def test_scanned_pdf_fails_with_clear_message_when_ocr_off(make_user, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "scanned_pdf_ocr_enabled", False)
    r = await u_post_file(make_user(), _scanned_pdf())
    assert r[0] == "failed"
    assert r[1]["failure_code"] == "NO_TEXT_FOUND"


async def test_long_scanned_pdf_is_refused_before_spending_ai(make_user, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "scanned_pdf_ocr_max_pages", 2)
    r = await u_post_file(make_user(), _scanned_pdf(3))
    assert r[0] == "failed"
    assert r[1]["failure_code"] == "SCAN_TOO_LARGE"


async def test_long_scanned_pdf_is_read_in_batches(make_user, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "ocr_batch_pages", 2)
    u = make_user()
    r = await u.post("/api/v1/documents/file", files={"file": ("scan.pdf", _scanned_pdf(5), "application/pdf")})
    doc_id = r.json()["document"]["id"]
    ran = await drain_jobs()
    assert ran == ["completed"] * 4  # split + 3 batches of 2, 2, 1 pages
    st = (await u.get(f"/api/v1/documents/{doc_id}/status")).json()
    assert st["status"] == "ready", st
    assert st["page_count"] == 5 and st["chunk_count"] >= 1
    doc = (await u.get(f"/api/v1/documents/{doc_id}")).json()
    assert doc["metadata"]["ocr"]["done"] == doc["metadata"]["ocr"]["batches"] == 3
    assert (await u.delete(f"/api/v1/documents/{doc_id}")).status_code == 204


async def test_large_upload_is_split_into_parts(make_user, monkeypatch):
    from app.core.config import get_settings

    data = _pdf("Mitochondria are the powerhouse of the cell. " * 40)
    part = len(data) // 3 + 1
    monkeypatch.setattr(get_settings(), "upload_part_bytes", part)
    u = make_user()
    r = await u.post("/api/v1/documents/upload", json={"filename": "big.pdf", "mime_type": "application/pdf",
                                                       "size_bytes": len(data)})
    assert r.status_code == 201, r.text
    body = r.json()
    assert len(body["parts"]) == 3 and body["part_size_bytes"] == part
    for i, p in enumerate(body["parts"]):
        put = await u.client.put(p["url"].replace("http://localhost:8000", ""),
                                 content=data[i * part:(i + 1) * part], headers={"content-type": "application/pdf"})
        assert put.status_code == 200
    doc_id = body["document"]["id"]
    assert (await u.post(f"/api/v1/documents/{doc_id}/complete")).status_code == 202
    await drain_jobs()
    st = (await u.get(f"/api/v1/documents/{doc_id}/status")).json()
    assert st["status"] == "ready", st
    dl = (await u.get(f"/api/v1/documents/{doc_id}/download")).json()
    assert len(dl["parts"]) == 3
    assert (await u.delete(f"/api/v1/documents/{doc_id}")).status_code == 204


def test_split_pdf_keeps_batches_small():
    from pypdf import PdfReader

    from app.services.extraction import split_pdf

    batches = split_pdf(_scanned_pdf(5), [1, 2, 4, 5], max_pages=3, max_bytes=10**7)
    assert [pages for pages, _ in batches] == [[1, 2, 4], [5]]
    assert len(PdfReader(__import__("io").BytesIO(batches[0][1])).pages) == 3
    tiny = split_pdf(_scanned_pdf(4), [1, 2, 3, 4], max_pages=4, max_bytes=1)
    assert [pages for pages, _ in tiny] == [[1], [2], [3], [4]]


async def u_post_file(u, data):
    r = await u.post("/api/v1/documents/file", files={"file": ("scan.pdf", data, "application/pdf")})
    doc_id = r.json()["document"]["id"]
    await drain_jobs()
    st = (await u.get(f"/api/v1/documents/{doc_id}/status")).json()
    return st["status"], st


async def test_link_rejects_private_addresses(make_user):
    u = make_user()
    r = await u.post("/api/v1/documents/link", json={"url": "http://169.254.169.254/latest/meta-data"})
    assert r.status_code == 202
    await drain_jobs()
    doc = (await u.get(f"/api/v1/documents/{r.json()['document']['id']}")).json()
    assert doc["status"] == "failed" and doc["failure_code"] == "UNSAFE_URL"


async def test_roadmap_from_notes_sees_the_whole_document(make_user):
    from sqlalchemy import select

    from app.core.database import service_session
    from app.models import Document
    from app.modules.roadmaps.service import notes_digest

    u = make_user()
    chapters = "\n\n".join(f"# Chapter {i}\n\n" + (f"Chapter {i} covers orthographic projection part {i}. " * 40)
                           for i in range(1, 41))
    r = await u.post("/api/v1/documents/text", json={"title": "Engineering Drawing", "text": chapters})
    doc_id = r.json()["document"]["id"]
    await drain_jobs()
    assert (await u.get(f"/api/v1/documents/{doc_id}")).json()["status"] == "ready"

    async with service_session() as s:
        doc = (await s.execute(select(Document).where(Document.id == doc_id))).scalar_one()
        digest = await notes_digest(s, doc, 16000)
    assert "Chapter 1 " in digest and "Chapter 40" in digest  # sampled start to end, not just the first pages
    assert len(digest) <= 16000

    g = (await u.post("/api/v1/goals", json={"title": "Engineering Drawing"})).json()
    r = await u.post("/api/v1/roadmaps/generate", json={"goal_id": g["id"], "document_ids": [doc_id]})
    assert r.status_code == 202, r.text
    await drain_jobs()
    job = (await u.get(f"/api/v1/jobs/{r.json()['job_id']}")).json()
    assert job["status"] == "completed", job


async def test_nul_characters_in_extracted_text_are_dropped(make_user, monkeypatch):
    """pypdf returns \\x00 for some fonts; Postgres rejects NUL in text, which failed a real 24-page upload."""
    from app.services import extraction
    from app.services.chunking import Page

    real = extraction._extract_pdf

    def with_nul(data: bytes):  # noqa: ANN202
        out = real(data)
        out.pages = [Page(p.number, p.text + "\x00 Spring Boot\x00") for p in out.pages]
        return out

    monkeypatch.setattr(extraction, "_extract_pdf", with_nul)
    u = make_user()
    r = await u_post_file(u, _pdf("Servlets handle HTTP requests in Java web applications. " * 5))
    assert r[0] == "ready", r[1]


def _photo_pdf(pages: int = 2) -> bytes:
    """A phone-scanner style PDF: each page is one big JPEG photo."""
    from fpdf import FPDF
    from PIL import Image, ImageDraw

    pdf = FPDF()
    for i in range(pages):
        im = Image.new("RGB", (1400, 2000), "white")
        ImageDraw.Draw(im).text((100, 100), f"Belt drive page {i + 1}", fill="black")
        buf = __import__("io").BytesIO()
        im.save(buf, "JPEG")
        pdf.add_page()
        pdf.image(buf, x=0, y=0, w=210, h=297)
    return bytes(pdf.output())


def test_scan_photos_are_sent_small():
    from app.services.extraction import OCR_MAX_SIDE, page_payloads

    payloads = page_payloads(_photo_pdf(2))
    assert [m for _, m in payloads] == ["image/jpeg", "image/jpeg"]
    from PIL import Image

    im = Image.open(__import__("io").BytesIO(payloads[0][0]))
    assert max(im.size) <= OCR_MAX_SIDE
    assert [m for _, m in page_payloads(_scanned_pdf(1))] == ["application/pdf"]


async def test_printed_page_the_model_wont_copy_is_read_as_notes(make_user, monkeypatch):
    from app.ai.provider import PAGE_OCR_PROMPT, FakeProvider, LLMResult, ProviderError

    async def picky(self, data, mime_type, model, prompt=None):
        if prompt == PAGE_OCR_PROMPT:
            raise ProviderError("no text", retryable=False, code="RECITATION")
        return LLMResult(text="Belt drives transmit power between parallel shafts using friction.",
                         provider="fake", model=model)

    monkeypatch.setattr(FakeProvider, "extract_image_text", picky)
    r = await u_post_file(make_user(), _photo_pdf(2))
    assert r[0] == "ready", r[1]
    assert r[1]["page_count"] == 2


async def test_failed_pages_are_retried_without_rereading_the_rest(make_user, monkeypatch):
    from app.ai.provider import FakeProvider, LLMResult, ProviderError

    calls = {"n": 0}

    async def flaky(self, data, mime_type, model, prompt=None):
        calls["n"] += 1
        if calls["n"] == 2:
            raise ProviderError("rate limited", retryable=True, code="PROVIDER_ERROR", status=429)
        return LLMResult(text="Gear drives give a positive drive with no slip.", provider="fake", model=model)

    monkeypatch.setattr(FakeProvider, "extract_image_text", flaky)
    u = make_user()
    r = await u.post("/api/v1/documents/file", files={"file": ("scan.pdf", _photo_pdf(3), "application/pdf")})
    doc_id = r.json()["document"]["id"]
    for _ in range(4):
        await drain_jobs()
        from sqlalchemy import func, update

        from app.core.database import service_session
        from app.models import Job

        async with service_session() as s:  # skip the retry backoff
            await s.execute(update(Job).where(Job.status == "queued").values(run_after=func.now()))
    st = (await u.get(f"/api/v1/documents/{doc_id}/status")).json()
    assert st["status"] == "ready", st
    assert calls["n"] == 4  # 3 pages + 1 retry of the failed page


async def _topic(u, title="Algebra"):
    from tests.integration.test_learning_flow import _goal_with_active_roadmap

    goal, roadmap = await _goal_with_active_roadmap(u)
    return goal["id"], roadmap["modules"][0]["topics"][0]["id"]


def _oembed(monkeypatch, title):
    """Fakes the title lookup, and a video without a transcript, so nothing reaches YouTube."""
    from app.modules.documents import router
    from app.services.extraction import ExtractionError
    from app.workers import tasks

    seen = []

    async def no_transcript(video_id, language):
        raise ExtractionError("TRANSCRIPT_UNAVAILABLE", "No transcript.")

    monkeypatch.setattr(tasks, "extract_youtube", no_transcript)

    async def fake(url):
        seen.append(url)
        return title

    monkeypatch.setattr(router, "oembed_title", fake)
    return seen


@pytest.mark.parametrize("url", ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5", "https://youtu.be/dQw4w9WgXcQ",
                                 "https://www.youtube.com/shorts/dQw4w9WgXcQ"])
async def test_youtube_link_gets_its_real_title(make_user, monkeypatch, url):
    u = make_user()
    seen = _oembed(monkeypatch, "Index laws in 10 minutes")
    doc = (await u.post("/api/v1/documents/link", json={"url": url})).json()["document"]
    assert seen == ["https://www.youtube.com/watch?v=dQw4w9WgXcQ"]
    assert doc["title"] == "Index laws in 10 minutes" and doc["kind"] == "video"
    assert doc["metadata"]["video_id"] == "dQw4w9WgXcQ"
    await drain_jobs()


async def test_youtube_link_saves_with_its_url_when_oembed_fails(make_user, monkeypatch):
    u = make_user()
    _oembed(monkeypatch, None)
    r = await u.post("/api/v1/documents/link", json={"url": "https://youtu.be/dQw4w9WgXcQ"})
    assert r.status_code == 202 and r.json()["document"]["title"] == "https://youtu.be/dQw4w9WgXcQ"
    # The learner's own title wins and needs no lookup.
    seen = _oembed(monkeypatch, "From YouTube")
    r = await u.post("/api/v1/documents/link", json={"url": "https://youtu.be/dQw4w9WgXcQ", "title": "Mine"})
    assert r.json()["document"]["title"] == "Mine" and seen == []
    await drain_jobs()


async def test_oembed_title_never_raises(monkeypatch):
    import httpx

    from app.services import youtube

    real = httpx.AsyncClient

    def answer(handler):
        monkeypatch.setattr(youtube.httpx, "AsyncClient",
                            lambda **kw: real(transport=httpx.MockTransport(handler), **kw))

    def boom(request):
        raise httpx.ConnectTimeout("slow")

    answer(lambda q: httpx.Response(200, json={"title": " Surds "}))
    assert await youtube.oembed_title("https://www.youtube.com/watch?v=x") == "Surds"
    for bad in (boom, lambda q: httpx.Response(401), lambda q: httpx.Response(200, text="<html>"),
                lambda q: httpx.Response(200, json=[1]), lambda q: httpx.Response(200, json={"title": None})):
        answer(bad)
        assert await youtube.oembed_title("https://www.youtube.com/watch?v=x") is None


async def test_source_belongs_to_a_topic(make_user):
    u, other = make_user(), make_user()
    goal_id, topic_id = await _topic(u)
    note = {"title": "Class notes", "text": "Index laws add the powers."}
    doc = (await u.post("/api/v1/documents/text", json={**note, "topic_id": topic_id})).json()["document"]
    assert (doc["topic_id"], doc["goal_id"]) == (topic_id, goal_id)  # a topic brings its goal
    loose = (await u.post("/api/v1/documents/text", json=note)).json()["document"]
    assert loose["topic_id"] is None and loose["goal_id"] is None

    listed = (await u.get("/api/v1/documents", params={"topic_id": topic_id})).json()["items"]
    assert [d["id"] for d in listed] == [doc["id"]]

    path = f"/api/v1/documents/{loose['id']}"
    moved = (await u.patch(path, json={"topic_id": topic_id})).json()
    assert (moved["topic_id"], moved["goal_id"]) == (topic_id, goal_id)
    whole_goal = (await u.patch(path, json={"goal_id": goal_id})).json()
    assert (whole_goal["topic_id"], whole_goal["goal_id"]) == (None, goal_id)
    cleared = (await u.patch(path, json={"goal_id": None})).json()
    assert (cleared["topic_id"], cleared["goal_id"]) == (None, None)

    # Someone else's topic can't be used.
    assert (await other.post("/api/v1/documents/text", json={**note, "topic_id": topic_id})).status_code == 404
    await drain_jobs()
