import { describe, expect, it } from "vitest";
import { LAUNCH_AT, countdown, launchPhase, routeProgress } from "./launch";

describe("launch countdown", () => {
  it("splits the time left into days, hours, minutes and seconds", () => {
    const left = ((23 * 24 + 5) * 3600 + 7 * 60 + 9) * 1000;
    expect(countdown(LAUNCH_AT - left)).toEqual({ days: 23, hours: 5, minutes: 7, seconds: 9 });
  });
  it("reaches zero at the launch, not a second early, and never goes below it", () => {
    expect(countdown(LAUNCH_AT - 1).seconds).toBe(1);
    expect(countdown(LAUNCH_AT)).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0 });
    expect(countdown(LAUNCH_AT + 5000).seconds).toBe(0);
  });
  it("launches at midnight on 25 January in India", () => {
    expect(new Date(LAUNCH_AT).toISOString()).toBe("2027-01-24T18:30:00.000Z");
  });
  it("only says open when sign-up is open, and for a week", () => {
    expect(launchPhase(LAUNCH_AT - 1, true)).toBe("counting");
    expect(launchPhase(LAUNCH_AT, true)).toBe("hidden");
    expect(launchPhase(LAUNCH_AT, false)).toBe("open");
    expect(launchPhase(LAUNCH_AT + 8 * 86_400_000, false)).toBe("hidden");
  });
  it("keeps the plane on the route", () => {
    expect(routeProgress(0)).toBe(0);
    expect(routeProgress(LAUNCH_AT + 1)).toBe(1);
  });
});
