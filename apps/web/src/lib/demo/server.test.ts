// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import createClient from "openapi-fetch";
import type { components, paths } from "@/lib/api/schema";
import { demoFetch, resetDemo } from "./server";

beforeEach(() => {
  localStorage.clear();
  resetDemo();
  vi.stubGlobal("setTimeout", (fn: () => void) => { queueMicrotask(fn); return 0; }); // skip the demo's pretend delay
  return () => vi.unstubAllGlobals();
});

const api = createClient<paths>({ baseUrl: "http://demo.test", fetch: demoFetch });

async function lessonsFor(title: string) {
  const goal = (await api.POST("/api/v1/goals", { body: { title } })).data!;
  await api.POST("/api/v1/roadmaps/generate", { body: { goal_id: goal.id } });
  const roadmaps = (JSON.parse(Object.values({ ...localStorage })[0] as string) as { roadmaps: components["schemas"]["RoadmapOut"][] }).roadmaps;
  const out: { title: string; text: string }[] = [];
  for (const t of roadmaps[0].modules.flatMap((m) => m.topics)) {
    const lesson = await api.POST("/api/v1/lessons/generate", { body: { topic_id: t.id } });
    out.push({ title: t.title, text: JSON.stringify(lesson.data) });
  }
  return out;
}

it("gives every topic of the belt and gear roadmap the belt and gear lesson", async () => {
  const lessons = await lessonsFor("Transmission of Motion and Power");
  expect(lessons).toHaveLength(8);
  for (const l of lessons) expect(l.text, l.title).toContain("Velocity Ratio of a Belt Drive");
});

it("keeps belts and gears out of every other goal", async () => {
  for (const goal of ["Coupling in software design", "Fire extinguisher maintenance checks and safety standards"]) {
    resetDemo();
    for (const l of await lessonsFor(goal)) expect(l.text, l.title).not.toMatch(/belt|gear|tata/i);
  }
});
