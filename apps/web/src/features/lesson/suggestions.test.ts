import { describe, expect, it } from "vitest";
import type { AssessmentSummary, DocumentItem, Flashcard, Topic } from "@/lib/api/types";
import { buildSuggestions, type SuggestionInput } from "./suggestions";
import { quoteFromSelection } from "./reader-storage";

const T = "topic-1";
const card = (over: Partial<Flashcard>): Flashcard => ({
  id: "c", deck: "Index laws", front: "f", back: "b", language: "en", origin: "ai", topic_id: T, document_id: null, state: "review",
  due_at: "2026-12-03T00:00:00Z", interval_days: 1, repetitions: 1, lapses: 0, last_reviewed_at: null, suspended: false,
  created_at: "2026-12-01T00:00:00Z", ...over,
});
const topic = (id: string, title: string, mastery_score: number | null): Topic => ({
  id, title, objective: "", difficulty: "beginner", position: 1, estimated_minutes: 20, prerequisites: [], milestone: null,
  status: "completed", started_at: null, completed_at: null, mastery_score,
});
const quiz = (over: Partial<AssessmentSummary>): AssessmentSummary => ({
  id: "q1", topic_id: T, title: "Quiz", difficulty: "mixed", question_count: 5, language: "en", created_at: "2026-12-02T00:00:00Z", ...over,
});
const empty: SuggestionInput = { topicId: T, hasLesson: true, assessments: [], dueCards: [], library: [], sourceDocuments: [], roadmapTopics: [] };

describe("buildSuggestions", () => {
  it("offers only a new quiz when the learner has no other data", () => {
    const s = buildSuggestions(empty);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ kind: "Quiz · 5 questions", target: { action: "quiz" } });
  });

  it("suggests nothing without a lesson or any data", () => {
    expect(buildSuggestions({ ...empty, hasLesson: false })).toEqual([]);
  });

  it("uses this topic's newest quiz and its best score", () => {
    const s = buildSuggestions({
      ...empty,
      assessments: [quiz({ id: "old", created_at: "2026-11-01T00:00:00Z" }), quiz({ id: "new", best_score: 62.4, attempts: 2 }), quiz({ id: "other", topic_id: "x" })],
    });
    expect(s[0]).toMatchObject({ target: { href: "/quiz/new" }, reason: "Your best score is 62%" });
  });

  it("counts only this topic's due cards and says why", () => {
    const s = buildSuggestions({ ...empty, dueCards: [card({ id: "a", lapses: 2 }), card({ id: "b", state: "new" }), card({ id: "c", topic_id: "other" })] });
    expect(s[1]).toMatchObject({ kind: "Flashcards · 2 due", title: "Index laws", reason: "You forgot 1 of these before", target: { href: "/review" } });
  });

  it("lists other topics under 75%, lowest first, and skips this topic and untested ones", () => {
    const s = buildSuggestions({
      ...empty,
      hasLesson: false,
      roadmapTopics: [topic(T, "This one", 40), topic("a", "Surds", 70), topic("b", "Powers", 33), topic("c", "Logs", 90), topic("d", "New", null), topic("e", "Zero", 0)],
    });
    expect(s.map((x) => x.title)).toEqual(["Powers", "Surds"]);
    expect(s[0].reason).toBe("Scored 33%, under 75%: worth a review");
  });

  it("includes the notes the lesson was written from and caps the list", () => {
    const doc = { id: "d1", kind: "note", title: "Chapter 2 notes" } as DocumentItem;
    const s = buildSuggestions({
      ...empty,
      dueCards: [card({})],
      sourceDocuments: [doc],
      roadmapTopics: [topic("a", "Surds", 50), topic("b", "Powers", 60)],
    });
    expect(s).toHaveLength(4);
    expect(s.map((x) => x.key)).toEqual(["quiz-new", "cards", "doc-d1", "weak-a"]);
  });
});

describe("quoteFromSelection", () => {
  it("collapses whitespace and ignores tiny selections", () => {
    expect(quoteFromSelection("  the  T-square\nslides ")).toBe("the T-square slides");
    expect(quoteFromSelection(" a ")).toBeNull();
  });
  it("shortens long selections", () => {
    const q = quoteFromSelection("x".repeat(400), 10)!;
    expect(q).toHaveLength(10);
    expect(q.endsWith("…")).toBe(true);
  });
});
