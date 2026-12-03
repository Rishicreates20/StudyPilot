import { describe, expect, it } from "vitest";
import { monitoringEnabled, reportError, scrubEvent, shouldReport } from "./monitoring";
import { ApiError } from "./api/errors";

describe("monitoring", () => {
  it("is off without a DSN, and reporting is then a no-op", () => {
    expect(monitoringEnabled).toBe(false);
    expect(() => reportError(new Error("x"))).not.toThrow();
  });
  it("reports bugs and server failures only", () => {
    expect(shouldReport(new Error("bug"))).toBe(true);
    expect(shouldReport(new ApiError(502, {}))).toBe(true);
    expect(shouldReport(new ApiError(429, { code: "AI_DAILY_LIMIT" }))).toBe(false);
    expect(shouldReport(new ApiError(404, {}))).toBe(false);
    expect(shouldReport(new ApiError(0, {}))).toBe(false);
  });
  it("scrubs tokens and personal data", () => {
    const e = scrubEvent({
      request: { url: "https://app/x#access_token=abc", headers: { Authorization: "Bearer t", Accept: "*/*" }, cookies: { a: "b" }, data: "notes" },
      user: { id: "u1", email: "a@b.c", ip_address: "1.2.3.4" },
    });
    expect(e.request?.headers?.Authorization).toBe("[Filtered]");
    expect(e.request?.headers?.Accept).toBe("*/*");
    expect(e.request?.url).toBe("https://app/x");
    expect(e.request?.cookies).toBeUndefined();
    expect(e.request?.data).toBeUndefined();
    expect(e.user).toEqual({ id: "u1" });
  });
});
