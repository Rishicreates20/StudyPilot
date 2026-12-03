/** Pure scheduling helpers (no React), safe to import from server code and the demo API. */

/** Plan length in days for a daily study time: clamp(10..60, round(900 / minutes)). */
export function planDays(minutes: number): number {
  return Math.max(10, Math.min(60, Math.round(900 / (minutes || 1))));
}

export type Rating = "again" | "hard" | "good" | "easy";

/** Next review intervals from the current one (days). */
export function nextIntervals(days?: number): Record<Rating, string> {
  const d = days || 1;
  return {
    again: "< 1 hr",
    hard: Math.max(1, Math.round(d * 1.2)) + "d",
    good: Math.max(2, Math.round(d * 2.2)) + "d",
    easy: Math.max(4, Math.round(d * 3.5)) + "d",
  };
}
