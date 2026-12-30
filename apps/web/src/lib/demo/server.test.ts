// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { demoFetch, resetDemo } from "./server";

beforeEach(() => {
  localStorage.clear();
  resetDemo();
  vi.stubGlobal("setTimeout", (fn: () => void) => { queueMicrotask(fn); return 0; }); // skip the demo's pretend delay
  return () => vi.unstubAllGlobals();
});

async function call(method: string, path: string, body?: object) {
  const r = await demoFetch(new Request(`http://demo.test/api/v1${path}`, {
    method, body: body && JSON.stringify(body), headers: { "content-type": "application/json" },
  }));
  expect(r.ok, path).toBe(true);
  return r.json();
}

async function lessonsFor(title: string) {
  const goal = await call("POST", "/goals", { title });
  await call("POST", "/roadmaps/generate", { goal_id: goal.id });
  const db = JSON.parse(Object.values({ ...localStorage })[0] as string);
  const topics = db.roadmaps[0].modules.flatMap((m: { topics: { id: string; title: string }[] }) => m.topics);
  const out: { title: string; text: string }[] = [];
  for (const t of topics) out.push({ title: t.title, text: JSON.stringify(await call("POST", "/lessons/generate", { topic_id: t.id })) });
  return out;
}

it("gives every topic of the belt and gear roadmap the belt and gear lesson", async () => {
  const lessons = await lessonsFor("Transmission of Motion and Power");
  expect(lessons).toHaveLength(8);
  for (const l of lessons) expect(l.text, l.title).toContain("Velocity Ratio of a Belt Drive");
});

it("keeps belts and gears out of every other goal", async () => {
  for (const l of await lessonsFor("Coupling in software design")) expect(l.text, l.title).not.toMatch(/belt|gear|tata/i);
});
