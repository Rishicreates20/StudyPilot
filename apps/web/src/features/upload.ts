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

type UploadOpts = { kind: "note" | "assignment"; title?: string; dueDate?: string };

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
    return unwrap(api.POST("/api/v1/documents/file", { body: {} as never, bodySerializer: () => fd }));
  }

  const mime = mimeFor(file);
  const session = await unwrap(
    api.POST("/api/v1/documents/upload", {
      body: { filename: file.name, mime_type: mime, size_bytes: file.size, kind: opts.kind, title: opts.title || null, due_date: opts.dueDate || null },
    }),
  );
  const { upload, document } = session;
  const signed = parseSignedUrl(upload.url);
  try {
    if (signed && upload.token) {
      const { error } = await getSupabase().storage.from(signed.bucket).uploadToSignedUrl(signed.path, upload.token, file, { contentType: mime });
      if (error) throw error;
    } else {
      // Local development storage: a plain signed PUT served by the API.
      const res = await fetch(upload.url, { method: upload.method || "PUT", body: file, headers: { "content-type": mime } });
      if (!res.ok) throw new Error(`upload ${res.status}`);
    }
  } catch {
    // Don't leave an empty "awaiting upload" card behind.
    void api.DELETE("/api/v1/documents/{document_id}", { params: { path: { document_id: document.id } } }).catch(() => undefined);
    throw new ApiError(0, { code: "UPLOAD_FAILED", message: "The upload didn't finish. Check your connection and try again." });
  }
  return unwrap(api.POST("/api/v1/documents/{document_id}/complete", { params: { path: { document_id: document.id } } }));
}
