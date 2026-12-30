/** Small, pure formatting helpers shared by the screens (unit-tested in format.test.ts). */

export function minutesLabel(min: number): string {
  if (min < 60) return `${Math.max(0, Math.round(min))} min`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h} hr ${m} min` : `${h} hr${h === 1 ? "" : "s"}`;
}

export function plural(n: number, one: string, many = one + "s"): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "Now", "5m ago", "2h ago", "Yesterday", "Mon", "3 Nov". */
export function relativeTime(iso: string, now: Date = new Date()): string {
  const t = new Date(iso);
  const diff = (now.getTime() - t.getTime()) / 1000;
  if (diff < 60) return "Now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (t.getTime() >= startOfToday) return `${Math.floor(diff / 3600)}h ago`;
  if (t.getTime() >= startOfToday - 86400000) return "Yesterday";
  if (t.getTime() >= startOfToday - 6 * 86400000) return t.toLocaleDateString("en-IN", { weekday: "short" });
  return t.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/** "Today", "Tomorrow", "Fri 5 Dec" for a YYYY-MM-DD due date. */
export function dueLabel(date: string, now: Date = new Date()): { label: string; overdue: boolean } {
  const [y, m, d] = date.split("-").map(Number);
  const due = new Date(y, m - 1, d).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const days = Math.round((due - today) / 86400000);
  if (days < 0) return { label: `Overdue since ${new Date(due).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`, overdue: true };
  if (days === 0) return { label: "Due today", overdue: false };
  if (days === 1) return { label: "Due tomorrow", overdue: false };
  return { label: `Due ${new Date(due).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}`, overdue: false };
}

export function fileSize(bytes?: number | null): string | null {
  if (bytes == null) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function hostOf(url?: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** "mm:ss" for the focus timer. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** "12:40" for a video length. */
export function duration(seconds?: number | null): string | undefined {
  if (!seconds) return undefined;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

export type Band = "mastered" | "competent" | "developing" | "not-assessed";

/** Mastery band from a 0-100 score, matching the design system and the API. */
export function bandOf(score?: number | null): Band {
  if (score == null || score <= 0) return "not-assessed";
  if (score >= 85) return "mastered";
  if (score >= 70) return "competent";
  return "developing";
}

/** API bands use underscores ("not_assessed"); the design system uses hyphens. */
export function normaliseBand(band?: string | null): Band | undefined {
  if (!band) return undefined;
  const b = band.replace(/_/g, "-");
  return b === "mastered" || b === "competent" || b === "developing" || b === "not-assessed" ? b : undefined;
}

export const LANGUAGE_LABELS: Record<string, string> = { en: "English", hi: "हिन्दी", or: "ଓଡ଼ିଆ" };

export function greeting(now: Date = new Date()): string {
  const h = now.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/** The device's IANA time zone, so "what did I ask yesterday?" means the learner's yesterday. */
export function deviceTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/** "Tue, 10 Nov 2026, 7:06 pm" on the learner's own clock. */
export const exactTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
