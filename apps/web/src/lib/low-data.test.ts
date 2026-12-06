import { describe, expect, it } from "vitest";
import { dataLabel, videoDataMB } from "./low-data";

describe("video data estimates", () => {
  it("estimates by length and quality", () => {
    expect(videoDataMB(600)).toBe(45); // 10 min at 360p
    expect(videoDataMB(600, "144p")).toBe(8);
    expect(videoDataMB(30)).toBe(2);
    expect(videoDataMB(null)).toBeNull();
    expect(dataLabel(3600)).toBe("About 270 MB at 360p");
    expect(dataLabel(undefined)).toBeUndefined();
  });
});
