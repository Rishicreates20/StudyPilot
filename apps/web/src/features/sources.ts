import type { DocumentItem } from "@/lib/api/types";
import { dueLabel, fileSize, hostOf } from "@/lib/format";

export const ACCEPT = ".pdf,.docx,.txt,.md,.markdown,.png,.jpg,.jpeg,.webp";
export const MAX_UPLOAD_MB = 100;
export const IN_FLIGHT = ["awaiting_upload", "uploaded", "queued", "processing"];

const SOURCE_LABEL: Record<string, string> = { pdf: "PDF", docx: "Word", text: "Text", markdown: "Markdown", image: "Photo" };

/** Text pasted into "Add notes" is stored by the API as notes.txt. */
export function isPasted(d: DocumentItem): boolean {
  return d.source_type === "text" && d.filename === "notes.txt";
}

/** Whether we have text from this source to study, quiz or answer from. */
export const isReadable = (d: DocumentItem) => (d.status === "ready" || d.status === "partial") && !isLinkOnly(d);

/** A video saved without its transcript: it can be opened, but there's nothing in it we can read. */
export const isLinkOnly = (d: DocumentItem) => d.status === "partial" && !d.chunk_count;

type CardType = "note" | "quiz" | "video" | "link" | "assignment";
type CardStatus = "ready" | "processing" | "failed" | "due" | "overdue" | "done" | "new";

const YT_ID = /^[\w-]{11}$/;

/** The video ID in a YouTube link (watch, youtu.be, shorts, live, embed), or null. Same rules as the API. */
export function youtubeId(link?: string | null): string | null {
  let u: URL;
  try {
    u = new URL((link ?? "").trim());
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  const [first, second] = u.pathname.split("/").filter(Boolean);
  const id =
    host === "youtu.be" ? first
    : host !== "youtube.com" ? null
    : first === "watch" ? u.searchParams.get("v")
    : ["shorts", "embed", "live", "v"].includes(first) ? second
    : null;
  return id && YT_ID.test(id) ? id : null;
}

export const youtubeThumbnail = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

/** Maps an API document onto the design-system SourceCard's type, meta, thumbnail and status. */
export function sourceCardProps(
  d: DocumentItem,
  { thumbnails = true }: { thumbnails?: boolean } = {},
): { type: CardType; meta?: string; detail?: string; status?: CardStatus; statusLabel?: string; thumbnail?: string } {
  const video = thumbnails && d.kind === "video" ? youtubeId(d.external_url) : null;
  return { ...cardProps(d), ...(video ? { thumbnail: youtubeThumbnail(video) } : {}) };
}

function cardProps(d: DocumentItem): { type: CardType; meta?: string; detail?: string; status?: CardStatus; statusLabel?: string } {
  const type: CardType = d.kind === "assignment" ? "assignment" : d.kind === "video" ? "video" : d.kind === "link" ? "link" : "note";
  const meta =
    d.kind === "video" || d.kind === "link"
      ? hostOf(d.external_url) ?? undefined
      : isPasted(d)
        ? "Pasted text"
        : [SOURCE_LABEL[d.source_type] ?? d.source_type.toUpperCase(), d.page_count ? `${d.page_count} pages` : fileSize(d.size_bytes)]
            .filter(Boolean)
            .join(" · ");

  if (IN_FLIGHT.includes(d.status)) return { type, meta, status: "processing", statusLabel: d.status === "processing" ? "Reading…" : "Queued" };
  if (d.status === "failed") return { type, meta, status: "failed", statusLabel: "Couldn't read", detail: d.failure_message ?? undefined };
  if (d.kind === "assignment") {
    if (d.assignment_done) return { type, meta, status: "done", statusLabel: "Done" };
    if (d.due_date) {
      const due = dueLabel(d.due_date);
      return { type, meta, status: due.overdue ? "overdue" : "due", statusLabel: due.label };
    }
  }
  return { type, meta, status: "ready", statusLabel: isLinkOnly(d) ? "Link only" : d.status === "partial" ? "Partly read" : undefined };
}

export type Filter = "all" | "notes" | "quizzes" | "sources" | "assignments";
export function matchesFilter(d: DocumentItem, f: Filter): boolean {
  if (f === "all") return true;
  if (f === "notes") return d.kind === "note";
  if (f === "sources") return d.kind === "video" || d.kind === "link";
  if (f === "assignments") return d.kind === "assignment";
  return false;
}

/** What to say while a source is being read. Long scans are read a few pages at a time and only move on while the app is open. */
export function readingNote(metadata: Record<string, unknown> | null | undefined): string {
  const ocr = metadata?.ocr as { batches?: number; done?: number; pages?: number } | undefined;
  if (ocr?.batches && ocr.batches > 1) {
    const pct = Math.round(((ocr.done ?? 0) / ocr.batches) * 100);
    return `Reading ${ocr.pages ?? "the"} scanned pages: ${pct}% done. Keep StudyPilot open until it finishes.`;
  }
  return "We're reading this now. It's ready to search in a minute or two.";
}
