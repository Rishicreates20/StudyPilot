import { describe, expect, it } from "vitest";
import type { DocumentItem } from "@/lib/api/types";
import { matchesFilter, sourceCardProps } from "./sources";

const base: DocumentItem = {
  id: "d1", kind: "note", source_type: "pdf", title: "Index laws", filename: "notes.pdf", mime_type: "application/pdf",
  size_bytes: 2048, external_url: null, due_date: null, assignment_done: false, language: "en", status: "ready",
  failure_code: null, failure_message: null, page_count: 3, chunk_count: 4, goal_id: null, metadata: {},
  created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:00:00Z",
};

describe("sourceCardProps", () => {
  it("describes a ready PDF note", () => {
    expect(sourceCardProps(base)).toMatchObject({ type: "note", meta: "PDF · 3 pages", status: "ready" });
  });
  it("labels pasted text", () => {
    expect(sourceCardProps({ ...base, source_type: "text", filename: "notes.txt", page_count: null }).meta).toBe("Pasted text");
  });
  it("shows processing and failure states", () => {
    expect(sourceCardProps({ ...base, status: "queued" })).toMatchObject({ status: "processing", statusLabel: "Queued" });
    expect(sourceCardProps({ ...base, status: "failed", failure_message: "Scanned pages only" })).toMatchObject({ status: "failed", detail: "Scanned pages only" });
  });
  it("uses the host for links and videos", () => {
    expect(sourceCardProps({ ...base, kind: "video", source_type: "youtube", external_url: "https://www.youtube.com/watch?v=x" })).toMatchObject({ type: "video", meta: "youtube.com" });
  });
  it("marks finished assignments as done", () => {
    expect(sourceCardProps({ ...base, kind: "assignment", assignment_done: true, due_date: "2020-01-01" })).toMatchObject({ status: "done" });
    expect(sourceCardProps({ ...base, kind: "assignment", due_date: "2020-01-01" })).toMatchObject({ status: "overdue" });
  });
  it("filters by kind", () => {
    expect(matchesFilter(base, "notes")).toBe(true);
    expect(matchesFilter({ ...base, kind: "link" }, "sources")).toBe(true);
    expect(matchesFilter(base, "assignments")).toBe(false);
  });
});
