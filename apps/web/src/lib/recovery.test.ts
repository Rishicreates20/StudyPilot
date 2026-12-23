import { describe, expect, it } from "vitest";
import { parseRecoveryLink } from "./recovery";

describe("parseRecoveryLink", () => {
  it("reads the session a reset link carries", () => {
    expect(parseRecoveryLink("", "#access_token=a&expires_in=3600&refresh_token=r&token_type=bearer&type=recovery"))
      .toEqual({ kind: "tokens", access_token: "a", refresh_token: "r" });
  });
  it("spots an expired or used link, in the hash or the query", () => {
    expect(parseRecoveryLink("", "#error=access_denied&error_code=otp_expired").kind).toBe("invalid");
    expect(parseRecoveryLink("?error=access_denied&error_code=otp_expired", "").kind).toBe("invalid");
  });
  it("refuses tokens that aren't from a reset link", () => {
    expect(parseRecoveryLink("", "#access_token=a&refresh_token=r&type=magiclink").kind).toBe("invalid");
    expect(parseRecoveryLink("", "#access_token=a&type=recovery").kind).toBe("invalid");
  });
  it("ignores a plain visit", () => {
    expect(parseRecoveryLink("", "").kind).toBe("none");
  });
});
