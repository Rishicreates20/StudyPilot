// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const { GET, POST, PATCH } = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn() }));
vi.mock("./api/client", () => ({
  api: { GET, POST, PATCH },
  idempotencyKey: () => "key",
  unwrap: async (call: Promise<{ data?: unknown; error?: unknown }>) => {
    const r = await call;
    if (r.error) throw r.error;
    return r.data;
  },
}));

import { setMemoryOwner, updateLearnerProfileMemory } from "@/features/learning-context/memory";
import { mutations } from "./mutations";

/** What the server says about this learner's quizzes. */
const onServer = (...quizzes: { id: string; attempts: number }[]) => GET.mockResolvedValue({ data: quizzes });

describe.each([
  ["a topic", () => mutations.generateAssessment("topic-1")],
  ["the learner's notes", () => mutations.quizFromDocuments(["doc-1"])],
])("asking for a quiz on %s again", (_name, ask) => {
  beforeEach(() => {
    localStorage.clear();
    setMemoryOwner("learner-1");
    let n = 0;
    GET.mockReset();
    POST.mockReset().mockImplementation(async () => ({ data: { id: `quiz-${++n}`, questions: [] } }));
  });

  it("writes new questions once the last quiz was handed in", async () => {
    expect((await ask()).id).toBe("quiz-1");
    onServer({ id: "quiz-1", attempts: 1 });
    expect((await ask()).id).toBe("quiz-2");
  });

  it("goes back to a quiz that was never handed in, without writing another", async () => {
    await ask();
    onServer({ id: "quiz-1", attempts: 0 });
    expect((await ask()).id).toBe("quiz-1");
    expect(POST).toHaveBeenCalledTimes(1);
  });

  it("ignores a quiz this account doesn't have", async () => {
    await ask();
    onServer();
    expect((await ask()).id).toBe("quiz-2");
  });

  it("still gives the learner a quiz when the check fails", async () => {
    await ask();
    GET.mockResolvedValue({ error: new Error("offline") });
    expect((await ask()).id).toBe("quiz-2");
  });
});

it("saves the study profile without the browser's own date stamp, which the API refuses", async () => {
  setMemoryOwner("learner-1");
  PATCH.mockResolvedValue({ data: {} });
  const { profile } = updateLearnerProfileMemory({ exam_or_certification: "NEET", preferred_subjects: ["Biology"] });
  expect(profile.updated_at).toBeTruthy();

  await mutations.updateMe({ display_name: "Asha", preferences: { learning_context: profile } } as never);

  const { body } = PATCH.mock.calls[0][1];
  expect(body.display_name).toBe("Asha");
  expect(body.preferences.learning_context).toEqual({
    status: "student", exam_or_certification: "NEET", target_company: "", role_or_apprenticeship: "", learning_goals: "",
    preferred_subjects: ["Biology"], skill_level: "beginner",
  });
});

it("asks the server every time the learner makes flashcards", async () => {
  setMemoryOwner("learner-1");
  POST.mockReset()
    .mockResolvedValueOnce({ data: [{ id: "card-1" }] })
    .mockResolvedValueOnce({ data: [{ id: "card-2" }] });
  await mutations.generateCards({ document_id: "doc-1", count: 8 });
  expect(await mutations.generateCards({ document_id: "doc-1", count: 8 })).toEqual([{ id: "card-2" }]);
});

it("sends the learner's roadmap request whole, without repeating the profile the server already has", async () => {
  setMemoryOwner("learner-1");
  updateLearnerProfileMemory({ exam_or_certification: "NEET", learning_goals: "Score well in every section" });
  POST.mockReset().mockResolvedValue({ data: { job_id: "job-1" } });
  const units = `Also cover these syllabus units: ${"Plant physiology; ".repeat(40)}`.trim();
  expect(units.length).toBeGreaterThan(500);

  await mutations.generateRoadmap("goal-1", units);
  expect(POST.mock.calls[0][1].body.instructions).toBe(units);
  await mutations.generateRoadmap("goal-1");
  expect(POST.mock.calls[1][1].body.instructions).toBeNull();
});
