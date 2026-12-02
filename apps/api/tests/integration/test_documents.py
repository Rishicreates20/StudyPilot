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
                                                         "size_bytes": 26 * 1024 * 1024})
    assert big.status_code == 413
    await drain_jobs()


async def test_scanned_pdf_fails_with_clear_message(make_user):
    from fpdf import FPDF

    pdf = FPDF()
    pdf.add_page()
    pdf.rect(10, 10, 50, 50)  # a page with no text at all
    data = bytes(pdf.output())
    r = await u_post_file(make_user(), data)
    assert r[0] == "failed"
    assert r[1]["failure_code"] == "NO_TEXT_FOUND"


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
