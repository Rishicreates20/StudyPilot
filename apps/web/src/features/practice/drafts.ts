import type { PracticeLanguage } from "@/lib/api/types";

/** Practice code is kept on this device as the learner types, so a closed tab or an offline judge loses nothing. */
const KEY = "studypilot-practice-drafts-v1";
const LANG_KEY = "studypilot-practice-language";
const DISMISS_KEY = "studypilot-practice-suggestion-dismissed";
const MAX_DRAFTS = 40;

interface Draft { source: string; at: number }
type Drafts = Record<string, Draft>;

function read(): Drafts {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    const v = raw ? JSON.parse(raw) : {};
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Drafts) : {};
  } catch {
    return {};
  }
}

const id = (slug: string, language: PracticeLanguage) => `${slug}:${language}`;

export function loadDraft(slug: string, language: PracticeLanguage): string | null {
  const d = read()[id(slug, language)];
  return d && typeof d.source === "string" ? d.source : null;
}

export function saveDraft(slug: string, language: PracticeLanguage, source: string): void {
  try {
    const all = read();
    // Strictly newer than every other draft, so two saves in the same millisecond still keep their order.
    const newest = Math.max(0, ...Object.values(all).map((d) => Number(d?.at) || 0));
    all[id(slug, language)] = { source: source.slice(0, 64 * 1024), at: Math.max(Date.now(), newest + 1) };
    // Keep the newest drafts only, so localStorage never fills up.
    const keep = Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, MAX_DRAFTS);
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(keep)));
  } catch {
    // Storage full or blocked: the editor keeps working, the draft just isn't kept.
  }
}

export function clearDraft(slug: string, language: PracticeLanguage): void {
  try {
    const all = read();
    delete all[id(slug, language)];
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {}
}

const LANGS: PracticeLanguage[] = ["py", "cpp", "c"];

export function preferredLanguage(): PracticeLanguage {
  try {
    const v = localStorage.getItem(LANG_KEY) as PracticeLanguage | null;
    return v && LANGS.includes(v) ? v : "py";
  } catch {
    return "py";
  }
}

export function setPreferredLanguage(language: PracticeLanguage): void {
  try {
    localStorage.setItem(LANG_KEY, language);
  } catch {}
}

/** "Not now" on Today's suggestion hides it on this device for two weeks. */
export function suggestionDismissed(now = Date.now()): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
    return at > 0 && now - at < 14 * 24 * 3600 * 1000;
  } catch {
    return false;
  }
}

export function dismissSuggestion(now = Date.now()): void {
  try {
    localStorage.setItem(DISMISS_KEY, String(now));
  } catch {}
}

/** Which code to open with: this device's draft, else the last code submitted, else the starter. */
export function initialSource(
  slug: string,
  language: PracticeLanguage,
  starter: Record<string, string>,
  last?: { language: string; source: string } | null,
): string {
  return loadDraft(slug, language) ?? (last && last.language === language ? last.source : null) ?? starter[language] ?? "";
}
