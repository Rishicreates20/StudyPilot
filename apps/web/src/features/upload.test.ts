import { describe, expect, it } from "vitest";
import { mimeFor, parseSignedUrl } from "./upload";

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
