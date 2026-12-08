import { describe, expect, it } from "vitest";
import type { StudyGuide, StudySection } from "@/lib/api/types";
import { applyProgress, nextPending, pageRange, score, startSection, withSection } from "./logic";

const q = (id: string, answer_index: number) => ({ id, level: 1 as const, prompt: id, options: ["a", "b", "c", "d"], answer_index, explanation: "x", page: null });
const notes = (qs: ReturnType<typeof q>[]) => ({ summary: "s", key_points: [], terms: [], values: [], steps: [], traps: [], memory_hooks: [], questions: qs });
const sec = (id: string, status: "pending" | "ready", qs: ReturnType<typeof q>[] = []): StudySection =>
  ({ id, position: 0, title: id, first_page: null, last_page: null, status, notes: status === "ready" ? notes(qs) : null });
const guide = (sections: StudySection[], answers: Record<string, number> = {}, revised: string[] = []): StudyGuide =>
  ({ document_id: "d", title: "Doc", page_unit: "page", sections, progress: { answers, revised } });

describe("study notes logic", () => {
  it("formats page ranges", () => {
    expect(pageRange(null, null)).toBe("");
    expect(pageRange(4, 4)).toBe("p. 4");
    expect(pageRange(3, 5)).toBe("pp. 3–5");
  });

  it("scores answered questions across sections", () => {
    const g = guide([sec("s1", "ready", [q("a", 1), q("b", 2)]), sec("s2", "ready", [q("c", 0)]), sec("s3", "pending")], { a: 1, b: 0 });
    expect(score(g)).toEqual({ answered: 2, right: 1, total: 3 });
  });

  it("starts at the first section not revised and prepares the next unwritten one", () => {
    const g = guide([sec("s1", "ready"), sec("s2", "pending"), sec("s3", "ready"), sec("s4", "pending")], {}, ["s1"]);
    expect(startSection(g)?.id).toBe("s2");
    expect(nextPending(g, "s2")?.id).toBe("s4");
    expect(nextPending(g, "s4")).toBeUndefined();
    expect(startSection(guide([sec("s1", "ready")], {}, ["s1"]))?.id).toBe("s1");
  });

  it("applies progress changes and replaces sections", () => {
    let p = applyProgress({ answers: {}, revised: [] }, { answer: { question_id: "a", choice: 2 }, revised: { section_id: "s1", done: true } });
    expect(p).toEqual({ answers: { a: 2 }, revised: ["s1"] });
    p = applyProgress(p, { revised: { section_id: "s1", done: false } });
    expect(p.revised).toEqual([]);
    const g = withSection(guide([sec("s1", "pending")]), sec("s1", "ready"));
    expect(g.sections[0].status).toBe("ready");
  });
});
