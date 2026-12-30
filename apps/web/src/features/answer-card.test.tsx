// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AskAnswer } from "@/lib/api/types";

vi.mock("@/lib/api/client", () => ({ api: {}, unwrap: vi.fn() }));

import { AnswerCard } from "./answer-card";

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

  it("keeps an answer that cites the notes first, even when they cover only part of the question", () => {
    const cite = { document_id: "d", document_title: "Graph notes", chunk_id: "c", page_number: 2, page_unit: "page" as const, section: null, snippet: "a queue", url: null };
    const t = text({ answer: "Your notes cover the queue.", citations: [cite], general_explanation: "The rest is general.", coverage_note: "Speed isn't covered." });
    expect(t.startsWith("Your notes cover the queue.")).toBe(true);
    expect(t.indexOf("Graph notes")).toBeLessThan(t.indexOf("General explanation, not from your sources"));
    expect(t).toContain("Speed isn't covered.");
  });

  it("keeps the answer from the notes first when they cover it", () => {
    const t = text({ grounded: true, answer: "From the notes.", general_explanation: "Extra background.", coverage_note: "Page 2 is missing." });
    expect(t.startsWith("From the notes.")).toBe(true);
    expect(t).toContain("Page 2 is missing.");
    expect(t).toContain("Extra background.");
  });

  it("links web sources and doesn't call the answer uncovered", () => {
    const { container } = render(<AnswerCard answer={{
      ...base, answer: "GATE is on 6 February [1].", general_explanation: "GATE is an exam.", web_status: "searched",
      web_sources: [{ number: 1, title: "GATE dates", url: "https://gate.example/dates", site: "gate.example", published: null }],
    }} />);
    expect(container.textContent!.startsWith("GATE is on 6 February [1].")).toBe(true);
    expect(container.textContent).toContain("[1] GATE dates · gate.example");
    expect(container.textContent).not.toContain("We didn't find this in your sources.");
    const link = container.querySelector("a")!;
    expect([link.getAttribute("href"), link.rel]).toEqual(["https://gate.example/dates", "noopener noreferrer nofollow"]);
  });

  it("shows which past questions an answer came from, with the time", () => {
    const t = text({ answer: "You asked about osmosis.", past_questions: [{ id: "p", question: "What is osmosis?", created_at: "2026-11-10T12:00:00Z" }] });
    expect(t).toContain("From your past questions");
    expect(t).toMatch(/10 Nov,? 2026.*What is osmosis\?/);
    expect(t).not.toContain("We didn't find this in your sources.");
  });

  it("says when the web couldn't be used", () => {
    expect(text({ web_status: "daily_limit" })).toContain("You've used today's web searches");
    expect(text({ web_status: "not_needed" })).not.toContain("web");
  });
});
