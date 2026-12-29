// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AskAnswer } from "@/lib/api/types";

vi.mock("@/lib/api/client", () => ({ api: {}, unwrap: vi.fn() }));

import { AnswerCard } from "./ask-sheet";

const base: AskAnswer = {
  answer: "Your notes don't cover this.", grounded: false, citations: [], general_explanation: null, coverage_note: null,
  follow_up_questions: [], documents_searched: [], ai_generated: true, history_id: null,
};
const text = (a: Partial<AskAnswer>) => render(<AnswerCard answer={{ ...base, ...a }} />).container.textContent ?? "";

afterEach(cleanup);

describe("AnswerCard", () => {
  it("leads with the explanation and leaves out unrelated notes when the notes don't cover the question", () => {
    const t = text({ general_explanation: "Breadth-first search runs in linear time.", coverage_note: "The sources are about belt drives." });
    expect(t.startsWith("General explanation, not from your sources")).toBe(true);
    expect(t.indexOf("Breadth-first search")).toBeLessThan(t.indexOf("Your notes don't cover this."));
    expect(t.match(/Breadth-first search/g)).toHaveLength(1);
    expect(t).not.toContain("belt drives");
  });

  it("still says so when there is no explanation to show", () => {
    expect(text({ coverage_note: "Nothing about this in your notes." })).toContain("Nothing about this in your notes.");
  });

  it("keeps the answer from the notes first when they cover it", () => {
    const t = text({ grounded: true, answer: "From the notes.", general_explanation: "Extra background.", coverage_note: "Page 2 is missing." });
    expect(t.startsWith("From the notes.")).toBe(true);
    expect(t).toContain("Page 2 is missing.");
    expect(t).toContain("Extra background.");
  });
});
