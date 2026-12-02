import pytest

from app.services.chunking import Page, chunk_pages, estimate_tokens
from app.services.exporter import ExportDoc, to_markdown, to_pdf
from app.services.extraction import extract_file, html_to_text, sniff_matches, youtube_video_id
from app.services.net import UnsafeURL, assert_public_url


@pytest.mark.parametrize("url,vid", [
    ("https://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"),
    ("https://youtu.be/dQw4w9WgXcQ?t=30", "dQw4w9WgXcQ"),
    ("https://m.youtube.com/shorts/dQw4w9WgXcQ", "dQw4w9WgXcQ"),
    ("https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ", None),
    ("https://www.youtube.com/watch?v=short", None),
    ("javascript:alert(1)", None),
])
def test_youtube_ids(url, vid):
    assert youtube_video_id(url) == vid


def test_file_signatures():
    assert sniff_matches("pdf", b"%PDF-1.7 ...")
    assert not sniff_matches("pdf", b"MZ\x90\x00")
    assert sniff_matches("image", b"\x89PNG\r\n\x1a\n....")
    assert sniff_matches("docx", b"PK\x03\x04")
    assert sniff_matches("text", "नमस्ते".encode())
    assert not sniff_matches("text", b"\x00\x01binary")


@pytest.mark.parametrize("url", [
    "http://127.0.0.1/admin", "http://169.254.169.254/latest/meta-data", "http://10.0.0.5/", "http://[::1]/",
    "file:///etc/passwd", "ftp://example.com/x", "http://user:pass@example.com/", "http://example.com:8080/",
    "http://localhost/",
])
async def test_ssrf_guard_rejects(url):
    with pytest.raises(UnsafeURL):
        await assert_public_url(url)


def test_html_to_text_drops_scripts():
    title, text = html_to_text("<html><title>T</title><script>evil()</script><h1>Head</h1><p>Body text</p></html>")
    assert title == "T" and "evil" not in text and "Head" in text and "Body text" in text


def test_chunks_keep_pages_sections_and_limits():
    pages = [Page(1, "# Intro\n\n" + "Word " * 900), Page(2, "Second page text.")]
    chunks = chunk_pages(pages, max_tokens=200, overlap_tokens=20)
    assert [c.index for c in chunks] == list(range(len(chunks)))
    assert {c.page_number for c in chunks} == {1, 2}
    assert chunks[0].section == "Intro"
    assert all(c.token_count <= 260 for c in chunks)
    assert estimate_tokens("ଓଡ଼ିଆ ଭାଷା") > 0


async def test_pdf_roundtrip_extraction_with_pages():
    doc = ExportDoc("Algebra")
    doc.h(1, "Index laws")
    doc.p("When multiplying powers with the same base, add the exponents. " * 3)
    pdf = to_pdf(doc)
    assert pdf.startswith(b"%PDF")
    extracted = await extract_file("pdf", pdf, "application/pdf")
    assert extracted.page_count == 1
    assert "exponents" in extracted.pages[0].text


def test_exports_render_indic_text():
    doc = ExportDoc("पुनरावृत्ति पत्र")
    doc.p("ଓଡ଼ିଆ ଭାଷାରେ ଟିପ୍ପଣୀ")
    doc.bullet("हिंदी में मुख्य बिंदु")
    md = to_markdown(doc).decode()
    assert "ଓଡ଼ିଆ" in md and "हिंदी" in md
    assert to_pdf(doc).startswith(b"%PDF")
