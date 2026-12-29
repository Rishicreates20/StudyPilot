import { describe, expect, it } from "vitest";
import type { DocumentItem } from "@/lib/api/types";
import { isLinkOnly, isReadable, matchesFilter, sourceCardProps, youtubeId } from "./sources";

const base: DocumentItem = {
  id: "d1", kind: "note", source_type: "pdf", title: "Index laws", filename: "notes.pdf", mime_type: "application/pdf",
  size_bytes: 2048, external_url: null, due_date: null, assignment_done: false, language: "en", status: "ready",
  failure_code: null, failure_message: null, page_count: 3, chunk_count: 4, goal_id: null, topic_id: null, metadata: {},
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
  it("tells a video saved as a link from a partly read file", () => {
    const partial = { ...base, status: "partial" };
    expect(sourceCardProps(partial).statusLabel).toBe("Partly read");
    expect([isLinkOnly(partial), isReadable(partial)]).toEqual([false, true]);
    const link = { ...partial, kind: "video", source_type: "youtube", chunk_count: 0 };
    expect(sourceCardProps(link).statusLabel).toBe("Link only");
    expect([isLinkOnly(link), isReadable(link)]).toEqual([true, false]);
  });
  it("uses the host for links and videos", () => {
    expect(sourceCardProps({ ...base, kind: "video", source_type: "youtube", external_url: "https://www.youtube.com/watch?v=x" })).toMatchObject({ type: "video", meta: "youtube.com" });
  });
  it("shows a YouTube video's own thumbnail, unless thumbnails are off", () => {
    const video = { ...base, kind: "video", source_type: "youtube", external_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" };
    expect(sourceCardProps(video).thumbnail).toBe("https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg");
    expect(sourceCardProps(video, { thumbnails: false }).thumbnail).toBeUndefined();
    expect(sourceCardProps({ ...base, kind: "link", external_url: "https://khanacademy.org/x" }).thumbnail).toBeUndefined();
  });
  it("marks finished assignments as done", () => {
    expect(sourceCardProps({ ...base, kind: "assignment", assignment_done: true, due_date: "2020-01-01" })).toMatchObject({ status: "done" });
    expect(sourceCardProps({ ...base, kind: "assignment", due_date: "2020-01-01" })).toMatchObject({ status: "overdue" });
  });
  it("reads the video ID from every kind of YouTube link", () => {
    for (const url of [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30", "https://m.youtube.com/watch?app=x&v=dQw4w9WgXcQ", "https://youtu.be/dQw4w9WgXcQ?si=abc",
      "https://youtube.com/shorts/dQw4w9WgXcQ", " https://www.youtube.com/live/dQw4w9WgXcQ ",
    ]) expect(youtubeId(url), url).toBe("dQw4w9WgXcQ");
    for (const url of ["https://youtube.com/@NPTEL", "https://youtu.be/short", "https://notyoutube.com/watch?v=dQw4w9WgXcQ", "not a link", null])
      expect(youtubeId(url), String(url)).toBeNull();
  });
  it("filters by kind", () => {
    expect(matchesFilter(base, "notes")).toBe(true);
    expect(matchesFilter({ ...base, kind: "link" }, "sources")).toBe(true);
    expect(matchesFilter(base, "assignments")).toBe(false);
  });
});
