import { describe, expect, it } from "vitest";
import { bandOf, clock, dueLabel, duration, fileSize, hostOf, minutesLabel, normaliseBand, relativeTime } from "./format";

describe("format", () => {
  it("labels minutes", () => {
    expect(minutesLabel(12)).toBe("12 min");
    expect(minutesLabel(60)).toBe("1 hr");
    expect(minutesLabel(150)).toBe("2 hr 30 min");
  });
  it("matches the design-system mastery bands", () => {
    expect(bandOf(0)).toBe("not-assessed");
    expect(bandOf(undefined)).toBe("not-assessed");
    expect(bandOf(1)).toBe("developing");
    expect(bandOf(69)).toBe("developing");
    expect(bandOf(70)).toBe("competent");
    expect(bandOf(84)).toBe("competent");
    expect(bandOf(85)).toBe("mastered");
    expect(normaliseBand("not_assessed")).toBe("not-assessed");
    expect(normaliseBand("weird")).toBeUndefined();
  });
  it("formats times", () => {
    const now = new Date(2026, 11, 2, 15, 0, 0);
    expect(relativeTime(new Date(2026, 11, 2, 14, 59, 30).toISOString(), now)).toBe("Now");
    expect(relativeTime(new Date(2026, 11, 2, 14, 30).toISOString(), now)).toBe("30m ago");
    expect(relativeTime(new Date(2026, 11, 2, 9, 0).toISOString(), now)).toBe("6h ago");
    expect(relativeTime(new Date(2026, 11, 1, 9, 0).toISOString(), now)).toBe("Yesterday");
    expect(clock(125)).toBe("02:05");
    expect(duration(760)).toBe("12:40");
    expect(duration(3725)).toBe("1:02:05");
  });
  it("labels due dates", () => {
    const now = new Date(2026, 11, 2, 15, 0);
    expect(dueLabel("2026-12-02", now)).toEqual({ label: "Due today", overdue: false });
    expect(dueLabel("2026-12-03", now)).toEqual({ label: "Due tomorrow", overdue: false });
    expect(dueLabel("2026-11-30", now).overdue).toBe(true);
  });
  it("describes files and links", () => {
    expect(fileSize(2048)).toBe("2 KB");
    expect(fileSize(null)).toBeNull();
    expect(hostOf("https://www.youtube.com/watch?v=1")).toBe("youtube.com");
    expect(hostOf("not a url")).toBeNull();
  });
});
