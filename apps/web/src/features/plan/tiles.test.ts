import { describe, expect, it } from "vitest";
import { planTiles, scoreSummary } from "./tiles";

const topic = (id: string, status: string, mastery_score: number | null = null) => ({ id, status, mastery_score });

describe("planTiles", () => {
  it("colours finished topics by the app's mastery bands and makes higher scores taller", () => {
    const [[a, b, c]] = planTiles([{ topics: [topic("a", "completed", 85), topic("b", "completed", 84), topic("c", "completed", 69)] }]);
    expect([a.kind, b.kind, c.kind]).toEqual(["mastered", "competent", "developing"]);
    expect(a.height).toBeGreaterThan(c.height);
  });

  it("marks one next topic: the active one, else the first unfinished one", () => {
    const kinds = (topics: ReturnType<typeof topic>[]) => planTiles([{ topics }])[0].map((t) => t.kind);
    expect(kinds([topic("a", "upcoming"), topic("b", "active")])).toEqual(["later", "next"]);
    expect(kinds([topic("a", "completed"), topic("b", "upcoming"), topic("c", "upcoming")])).toEqual(["done", "next", "later"]);
  });

  it("shows a finished topic with no quiz as done, not as a failed quiz", () => {
    const [[t]] = planTiles([{ topics: [topic("a", "completed", 0)] }]);
    expect(t).toEqual({ id: "a", kind: "done", height: 16 });
  });

  it("says in words what the colours show", () => {
    const tiles = planTiles([{ topics: [topic("a", "completed", 90), topic("b", "completed", 60), topic("c", "completed"), topic("d", "active")] }]).flat();
    expect(scoreSummary(tiles)).toBe("Quiz results: 1 mastered, 1 developing, 1 done without a quiz.");
  });
});
