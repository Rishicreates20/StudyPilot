"use client";

import { api, unwrap } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { isDemo } from "@/lib/env";
import { getSupabase } from "@/lib/supabase";

/** Browsers leave File.type empty for some types (often .md, sometimes .docx on Android), so fall back to the extension. */
const MIME_BY_EXT: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
  md: "text/markdown",
  markdown: "text/markdown",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

export function mimeFor(file: { name: string; type: string }): string {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const byExt = MIME_BY_EXT[ext];
  // Trust the extension when the browser's guess isn't one the API accepts (e.g. "application/octet-stream").
  if (byExt && !Object.values(MIME_BY_EXT).includes(file.type)) return byExt;
  return file.type || byExt || "application/octet-stream";
}

/** Supabase signed upload URLs look like …/storage/v1/object/upload/sign/{bucket}/{path}?token=… */
export function parseSignedUrl(url: string): { bucket: string; path: string } | null {
  const m = /\/object\/upload\/sign\/([^/]+)\/([^?]+)/.exec(url);
  return m ? { bucket: decodeURIComponent(m[1]), path: decodeURIComponent(m[2]) } : null;
}

type UploadOpts = { kind: "note" | "assignment"; title?: string; dueDate?: string; goalId?: string | null; topicId?: string | null; onProgress?: (label: string) => void };
type Signed = { url: string; method?: string; token?: string | null };

async function putBlob(target: Signed, blob: Blob, mime: string) {
  const signed = parseSignedUrl(target.url);
  if (signed && target.token) {
    const { error } = await getSupabase().storage.from(signed.bucket).uploadToSignedUrl(signed.path, target.token, blob, { contentType: mime });
    if (error) throw error;
  } else {
    // Local development storage: a plain signed PUT served by the API.
    const res = await fetch(target.url, { method: target.method || "PUT", body: blob, headers: { "content-type": mime } });
    if (!res.ok) throw new Error(`upload ${res.status}`);
  }
}

/** Byte ranges for each upload part. Large files are stored as several parts because the free storage plan caps one object's size. */
export function partSlices(size: number, partSize: number | null | undefined, count: number): Array<[number, number]> {
  if (!partSize || count <= 1) return [[0, size]];
  return Array.from({ length: count }, (_, i) => [i * partSize, Math.min(size, (i + 1) * partSize)] as [number, number]);
}

/** Large uploads come back as several parts; fetch them in order and join them into one file. */
export async function downloadParts(urls: string[]): Promise<Blob> {
  const blobs: Blob[] = [];
  for (const u of urls) {
    const res = await fetch(u);
    if (!res.ok) throw new Error(`download ${res.status}`);
    blobs.push(await res.blob());
  }
  return new Blob(blobs, { type: blobs[0]?.type || "application/octet-stream" });
}

/**
 * Uploads a file straight to private storage, then tells the API to start reading it.
 * The file never passes through the API function, so large PDFs aren't cut off by Vercel's ~4.5 MB request limit
 * (that limit is what made uploads fail with "We couldn't reach StudyPilot").
 */
export async function uploadSource(file: File, opts: UploadOpts) {
  if (isDemo) {
    // The in-browser demo API keeps everything in localStorage.
    const fd = new FormData();
    fd.append("file", file);
    fd.append("kind", opts.kind);
    if (opts.title) fd.append("title", opts.title);
    if (opts.dueDate) fd.append("due_date", opts.dueDate);
    if (opts.goalId) fd.append("goal_id", opts.goalId);
    if (opts.topicId) fd.append("topic_id", opts.topicId);
    return unwrap(api.POST("/api/v1/documents/file", { body: {} as never, bodySerializer: () => fd }));
  }

  const mime = mimeFor(file);
  const session = await unwrap(
    api.POST("/api/v1/documents/upload", {
      body: { filename: file.name, mime_type: mime, size_bytes: file.size, kind: opts.kind, title: opts.title || null, due_date: opts.dueDate || null, goal_id: opts.goalId ?? null, topic_id: opts.topicId ?? null },
    }),
  );
  const { upload, document } = session;
  const parts = session.parts?.length ? session.parts : [upload];
  const slices = partSlices(file.size, session.part_size_bytes, parts.length);
  try {
    for (let i = 0; i < parts.length; i++) {
      if (parts.length > 1) opts.onProgress?.(`Uploading part ${i + 1} of ${parts.length}…`);
      const [start, end] = slices[i];
      await putBlob(parts[i], parts.length > 1 ? file.slice(start, end) : file, mime);
    }
  } catch {
    // Don't leave an empty "awaiting upload" card behind.
    void api.DELETE("/api/v1/documents/{document_id}", { params: { path: { document_id: document.id } } }).catch(() => undefined);
    throw new ApiError(0, { code: "UPLOAD_FAILED", message: "The upload didn't finish. Check your connection and try again." });
  }
  return unwrap(api.POST("/api/v1/documents/{document_id}/complete", { params: { path: { document_id: document.id } } }));
}
