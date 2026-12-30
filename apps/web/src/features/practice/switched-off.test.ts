import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api/errors";
import { isPracticeOff } from "./switched-off";

describe("isPracticeOff", () => {
  it("is true only for the API's PRACTICE_OFF answer", () => {
    expect(isPracticeOff(new ApiError(404, { code: "PRACTICE_OFF", message: "Coding practice isn't available yet." }))).toBe(true);
    expect(isPracticeOff(new ApiError(404, { code: "RESOURCE_NOT_FOUND", message: "That practice problem doesn't exist." }))).toBe(false);
    expect(isPracticeOff(new Error("network"))).toBe(false);
    expect(isPracticeOff(null)).toBe(false);
  });
});
