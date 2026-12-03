/** Wording for daily allowances (AI generations, live video searches) and the notices shown when one runs out. */

export interface Allowance {
  used: number;
  limit?: number | null;
  remaining?: number | null;
}

/** Why live video search was skipped, in the learner's terms. */
export function degradedNote(reason?: string | null): string {
  if (reason === "daily_limit")
    return "You've used today's live video searches, so these come from StudyPilot's saved picks. New searches unlock at midnight.";
  if (reason === "quota_exhausted") return "Live video search is resting for today, so these come from StudyPilot's saved picks.";
  return "Showing saved results while live search is unavailable.";
}

/** "18 of 30 left", or "Unlimited" when the server sets no daily cap. */
export function allowanceLabel(a: Allowance): string {
  if (!a.limit) return "Unlimited";
  const left = a.remaining ?? Math.max(0, a.limit - a.used);
  return left === 0 ? `All ${a.limit} used` : `${left} of ${a.limit} left`;
}

/** Share of the allowance still available, 0..1 (1 when unlimited). */
export function allowanceLeft(a: Allowance): number {
  if (!a.limit) return 1;
  return Math.max(0, Math.min(1, (a.remaining ?? a.limit - a.used) / a.limit));
}

/** "Resets at 12:00 am" in the learner's own clock. */
export function resetLabel(iso: string, now: Date = new Date()): string {
  const at = new Date(iso);
  const time = at.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  const tomorrow = at.getTime() - now.getTime() > 12 * 3600_000 && at.getDate() !== now.getDate();
  return `Resets at ${time}${tomorrow ? " tomorrow" : ""}`;
}
