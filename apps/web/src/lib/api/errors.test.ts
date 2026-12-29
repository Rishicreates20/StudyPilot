import { describe, expect, it } from "vitest";
import { ApiError, errorMessage, isNotFound, toApiError } from "./errors";

describe("toApiError", () => {
  it("reads the API error envelope", () => {
    const e = toApiError(404, {
      success: false,
      error: { code: "ROADMAP_NOT_FOUND", message: "This goal has no roadmap yet.", retryable: false, correlation_id: "c1" },
    });
    expect(e.code).toBe("ROADMAP_NOT_FOUND");
    expect(e.message).toBe("This goal has no roadmap yet.");
    expect(e.correlationId).toBe("c1");
    expect(isNotFound(e)).toBe(true);
  });
  it("reads field issues", () => {
    const e = toApiError(422, { error: { code: "VALIDATION_ERROR", message: "Check the form.", details: [{ field: "body.title", issue: "Too short" }] } });
    expect(e.fieldIssue("title")).toBe("Too short");
  });
  it("falls back to a friendly message", () => {
    expect(toApiError(503, undefined).message).toMatch(/our side/);
    expect(toApiError(503, undefined).retryable).toBe(true);
    expect(new ApiError(0, {}).code).toBe("NETWORK_ERROR");
    expect(errorMessage(new Error("boom"))).toBe("boom");
    expect(errorMessage(42)).toMatch(/Something went wrong/);
  });
  it("names the fields the API refused", () => {
    const e = toApiError(422, { error: { code: "VALIDATION_FAILED", message: "Some fields are invalid.", details: [
      { field: "preferences.learning_context.target_company", issue: "String should have at most 160 characters" },
      { field: "preferences.learning_context.preferred_subjects.3", issue: "Input should be a valid string" },
    ] } });
    expect(errorMessage(e)).toBe("Check this and try again: target company, preferred subjects.");
    expect(errorMessage(toApiError(422, { error: { code: "VALIDATION_FAILED", message: "Some fields are invalid.", details: [] } }))).toBe("Some fields are invalid.");
    const specific = { code: "VALIDATION_FAILED", message: "Each question can be answered once.", details: [{ field: "responses.question_id", issue: "x" }] };
    expect(errorMessage(toApiError(422, { error: specific }))).toBe("Each question can be answered once.");
  });
});
