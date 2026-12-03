import { describe, expect, it } from "vitest";
import { allowanceLabel, allowanceLeft, degradedNote, resetLabel } from "./limits";
import { ApiError, errorTitle, isDailyLimit, isRateLimited, toApiError } from "./api/errors";

describe("allowances", () => {
  it("labels what's left", () => {
    expect(allowanceLabel({ used: 12, limit: 30, remaining: 18 })).toBe("18 of 30 left");
    expect(allowanceLabel({ used: 30, limit: 30, remaining: 0 })).toBe("All 30 used");
    expect(allowanceLabel({ used: 4, limit: null, remaining: null })).toBe("Unlimited");
    expect(allowanceLeft({ used: 15, limit: 30, remaining: 15 })).toBe(0.5);
    expect(allowanceLeft({ used: 3 })).toBe(1);
  });
  it("explains why video search fell back", () => {
    expect(degradedNote("daily_limit")).toMatch(/today's live video searches/);
    expect(degradedNote("quota_exhausted")).toMatch(/resting for today/);
    expect(degradedNote(null)).toMatch(/unavailable/);
  });
  it("says when limits reset", () => {
    expect(resetLabel("2026-12-03T18:30:00Z", new Date("2026-12-03T18:00:00Z"))).toMatch(/^Resets at /);
  });
});

describe("limit errors", () => {
  const daily = toApiError(429, { error: { code: "AI_DAILY_LIMIT", message: "You've used all 30 AI generations for today.", retryable: false } });
  const busy = toApiError(429, { error: { code: "AI_CAPACITY_REACHED", message: "Fully booked.", retryable: false } });
  const fast = toApiError(429, { error: { code: "RATE_LIMITED", message: "Wait 20 seconds.", retryable: true } });
  it("tells daily limits from short rate limits", () => {
    expect(isDailyLimit(daily) && isDailyLimit(busy)).toBe(true);
    expect(isRateLimited(daily)).toBe(false);
    expect(isRateLimited(fast) && !isDailyLimit(fast)).toBe(true);
    expect(isDailyLimit(new ApiError(500, {}))).toBe(false);
  });
  it("gives each a heading and keeps the server's message", () => {
    expect(errorTitle(daily)).toBe("That's it for today");
    expect(errorTitle(busy)).toBe("StudyPilot is busy today");
    expect(errorTitle(fast)).toBe("One moment");
    expect(errorTitle(new ApiError(500, {}))).toBe("That didn't load");
    expect(daily.message).toMatch(/30 AI generations/);
    expect(daily.retryable).toBe(false);
  });
});
