import { describe, expect, it } from "vitest";
import { mimeFor, parseSignedUrl, partSlices } from "./upload";
import { readingNote } from "./sources";

describe("mimeFor", () => {
  it("keeps a type the browser got right", () => {
    expect(mimeFor({ name: "notes.pdf", type: "application/pdf" })).toBe("application/pdf");
  });
  it("falls back to the extension when the browser leaves the type empty or generic", () => {
    expect(mimeFor({ name: "notes.md", type: "" })).toBe("text/markdown");
    expect(mimeFor({ name: "Week 3.DOCX", type: "application/octet-stream" })).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
  });
});

describe("parseSignedUrl", () => {
  it("reads the bucket and path from a Supabase signed upload URL", () => {
    const url = "https://abc.supabase.co/storage/v1/object/upload/sign/documents/u1/d1/Engineering%20Drawing%20JET.pdf?token=xyz";
    expect(parseSignedUrl(url)).toEqual({ bucket: "documents", path: "u1/d1/Engineering Drawing JET.pdf" });
  });
  it("returns null for the local development storage URL", () => {
    expect(parseSignedUrl("http://localhost:8000/api/v1/local-storage/tok")).toBeNull();
  });
});

describe("partSlices", () => {
  it("uploads small files whole", () => {
    expect(partSlices(500, null, 1)).toEqual([[0, 500]]);
  });
  it("cuts big files into byte ranges with a short last part", () => {
    expect(partSlices(50, 20, 3)).toEqual([[0, 20], [20, 40], [40, 50]]);
  });
});

describe("readingNote", () => {
  it("shows progress for long scans", () => {
    expect(readingNote({ ocr: { batches: 4, done: 1, pages: 30 } })).toBe("Reading 30 scanned pages: 25% done. Keep StudyPilot open until it finishes.");
  });
  it("falls back to the usual note", () => {
    expect(readingNote({})).toMatch(/reading this now/);
  });
});
