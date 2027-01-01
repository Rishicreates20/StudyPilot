/** Worldwide launch: 25 January 2027, midnight in India. One instant for everyone, whatever their time zone. */
export const LAUNCH_AT = Date.parse("2027-01-25T00:00:00+05:30");

/** The bar's route starts with the new year and ends at the launch. */
const ROUTE_FROM = Date.parse("2027-01-01T00:00:00+05:30");

/** How long the "open worldwide" message stays after the launch. */
const AFTER_MS = 7 * 86_400_000;

export interface Countdown { days: number; hours: number; minutes: number; seconds: number }

/** Time left, rounded up to a whole second so the clock reads zero exactly at the launch. */
export function countdown(now: number, target = LAUNCH_AT): Countdown {
  const s = Math.max(0, Math.ceil((target - now) / 1000));
  return { days: Math.floor(s / 86_400), hours: Math.floor(s / 3600) % 24, minutes: Math.floor(s / 60) % 60, seconds: s % 60 };
}

/** How far along the route we are, 0 to 1. */
export function routeProgress(now: number): number {
  return Math.min(1, Math.max(0, (now - ROUTE_FROM) / (LAUNCH_AT - ROUTE_FROM)));
}

export type LaunchPhase = "counting" | "open" | "hidden";

/** After zero, only say "open" if sign-up really is open; a build still in early access hides the bar instead. */
export function launchPhase(now: number, prelaunch: boolean): LaunchPhase {
  if (now < LAUNCH_AT) return "counting";
  return prelaunch || now >= LAUNCH_AT + AFTER_MS ? "hidden" : "open";
}
