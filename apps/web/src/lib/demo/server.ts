/**
 * Demo mode (NEXT_PUBLIC_DEMO_MODE=1): a small in-browser stand-in for the StudyPilot API so the app can be tried
 * without a backend or Supabase. Data is sample content kept in this browser's localStorage. It mirrors the response
 * shapes in apps/api/openapi.json closely enough to drive every screen; it is not a second implementation of the API.
 */
import type { components } from "../api/schema";

type S = components["schemas"];
type Json = Record<string, unknown>;

const KEY = "studypilot-demo-db";
const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(16).slice(2) + Date.now());
const now = () => new Date().toISOString();
const today = () => new Date().toISOString().slice(0, 10);
const planDays = (m: number) => Math.max(10, Math.min(60, Math.round(900 / (m || 1))));

interface Key { option_id?: string; value?: boolean }
interface Db {
  profile: S["ProfileOut"];
  goals: S["GoalOut"][];
  roadmaps: S["RoadmapOut"][];
  lessons: S["LessonOut"][];
  assessments: S["AssessmentOut"][];
  keys: Record<string, { key: Key; explanation: string; tags: string[] }>;
  attempts: Record<string, { assessment_id: string; started_at: string; result?: S["AttemptResultOut"] }>;
  mastery: Record<string, number>;
  cards: S["FlashcardOut"][];
  docs: S["DocumentOut"][];
  notifications: S["NotificationOut"][];
  recs: S["RecommendationOut"][];
  sessions: { date: string; minutes: number; topic_id?: string | null }[];
  exports: S["ExportOut"][];
  jobs: S["JobOut"][];
  shares?: S["ShareLinkOut"][];
}

function fresh(): Db {
  const t = now();
  return {
    profile: {
      id: "demo-learner", email: "demo@studypilot.app", display_name: "Alex", class_label: null, learning_level: "beginner",
      preferred_language: "en", timezone: "Asia/Kolkata", daily_minutes: 30, theme: "system", avatar: "student", plan_tier: "free",
      preferences: { sound_effects: true, show_streak: true, auto_play_next_lesson: false, use_my_documents_in_lessons: true, reminders: { enabled: false, time: "19:00", days: ["mon", "tue", "wed", "thu", "fri"] } },
      onboarding_completed_at: null, created_at: t, updated_at: t,
    },
    goals: [], roadmaps: [], lessons: [], assessments: [], keys: {}, attempts: {}, mastery: {}, cards: [], docs: [],
    notifications: [
      { id: uid(), kind: "system", title: "Welcome to the StudyPilot demo", body: "Everything here is sample content saved only in this browser.", data: {}, read_at: null, created_at: t },
    ],
    recs: [], sessions: [], exports: [], jobs: [],
  };
}

let db: Db | null = null;
function load(): Db {
  if (db) return db;
  try {
    const raw = localStorage.getItem(KEY);
    db = raw ? (JSON.parse(raw) as Db) : fresh();
  } catch {
    db = fresh();
  }
  return db;
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {}
}
export function resetDemo() {
  db = fresh();
  save();
}

class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}
const notFound = (what = "That") => new HttpError(404, "NOT_FOUND", `${what} wasn't found.`);

// ---------------------------------------------------------------- sample content
function buildRoadmap(goal: S["GoalOut"], version: number): S["RoadmapOut"] {
  const base = goal.title.replace(/\s+for .*$/i, "").trim() || goal.title;
  const plan: [string, string[]][] = [
    ["Foundations", [`What ${base} is about`, `Key terms in ${base}`, `First worked examples`]],
    ["Core skills", [`Core methods of ${base}`, `Common problem types`, `Avoiding typical mistakes`]],
    ["Practice and review", [`Mixed practice`, `Exam-style questions`]],
  ];
  const per = goal.daily_minutes;
  const id = uid();
  let pos = 0;
  const modules = plan.map(([title, topics], mi) => ({
    id: uid(), title, description: null, position: mi + 1, estimated_minutes: topics.length * per,
    topics: topics.map((tt) => ({
      id: uid(), title: tt, objective: `Understand and use: ${tt.toLowerCase()}.`, difficulty: mi === 0 ? "easy" : mi === 1 ? "medium" : "hard",
      position: ++pos, estimated_minutes: per, prerequisites: [], milestone: null, status: "upcoming", started_at: null, completed_at: null,
      mastery_score: null, mastery_band: "not_assessed",
    })),
  }));
  return {
    id, goal_id: goal.id, version, status: "draft", title: `${goal.title} roadmap`,
    summary: `A ${pos}-topic plan at ${per} minutes a day. Sample content for the demo.`,
    total_minutes: pos * per, plan_days: goal.plan_days, progress_percent: 0, generated_at: now(), activated_at: null,
    generation: { origin: "ai", provider: "demo", model: "sample", prompt_version: null, schema_version: null }, modules,
  };
}

function lessonFor(topic: S["TopicOut"], mode: string): S["LessonOut"] {
  const t = topic.title;
  const depth = mode === "simpler" ? "in plain words" : mode === "deep_dive" ? "in depth, with the reasons behind each step" : "step by step";
  return {
    id: uid(), topic_id: topic.id, version: 1, mode, language: "en", source_document_ids: [], ai_generated: true, created_at: now(),
    generation: { origin: "demo" },
    content: {
      title: t,
      objectives: [`Explain ${t.toLowerCase()} ${depth}`, "Work through an example on your own", "Spot the most common mistake"],
      sections: [
        { heading: "The big idea", body: `This is placeholder text for “${t}”. The demo has no AI, so every topic shows this same outline. In the real app, StudyPilot writes a lesson about this exact topic for your goal and level, and can ground it in the notes in your Vault.` },
        { heading: "How it works", body: `A real lesson explains the core idea of “${t}” in plain steps, links it to what you already know, and shows where it is used.` },
        { heading: "Putting it together", body: "Try the worked example, then cover the answer and do it again from memory. That's the fastest way to make it stick." },
      ],
      key_terms: [{ term: t, definition: "In the real app, key terms for this topic are defined here." }, { term: "Worked example", definition: "A problem solved step by step so you can copy the method." }],
      examples: [{ title: "Worked example", body: `In the real app, a worked example about “${t}” appears here, with code when the topic is about programming.`, code: null, code_language: null }],
      common_mistakes: ["Reading without trying an example yourself.", "Skipping the quick check at the end."],
      summary: `${t}: learn the idea, practise it on an example, then check yourself.`,
      quick_check: [{ question: "What is the fastest way to make a new idea stick?", answer: "Practise it yourself, then recall it from memory." }],
      citations: [],
    },
  };
}

function quizFor(topic: S["TopicOut"], d: Db): S["AssessmentOut"] {
  const id = uid();
  const qs: [string, string[], number, string, string][] = [
    [`This demo has no AI. In the real app, these questions are about “${topic.title}”. Which helps you remember most?`, ["Re-reading notes", "Testing yourself", "Highlighting", "Skipping practice"], 1, "Retrieval practice, testing yourself, beats re-reading.", "study skills"],
    ["After you learn a new idea, when should you review it?", ["Never", "Only the night before the exam", "A few days later, then spaced out", "Every minute"], 2, "Spaced review keeps an idea in memory with the least effort.", "spaced review"],
    ["What is a worked example for?", ["Copying the answer", "Seeing a method step by step", "Skipping the lesson", "Decoration"], 1, "A worked example shows the method so you can repeat it on your own.", "worked examples"],
  ];
  const questions = qs.map(([prompt, opts, correct, explanation, tag], i) => {
    const qid = uid();
    const options = opts.map((text, j) => ({ id: "abcd"[j], text }));
    d.keys[qid] = { key: { option_id: "abcd"[correct] }, explanation, tags: [tag] };
    return { id: qid, position: i + 1, type: "mcq", prompt, options, points: 1 };
  });
  return { id, topic_id: topic.id, goal_id: null, title: `${topic.title}: quick quiz`, difficulty: "mixed", question_count: questions.length, language: "en", status: "ready", created_at: now(), questions, ai_generated: true };
}

// ---------------------------------------------------------------- helpers
function allTopics(d: Db) {
  return d.roadmaps.flatMap((r) => r.modules.flatMap((m) => m.topics.map((t) => ({ t, r, m }))));
}
function findTopic(d: Db, id: string) {
  const hit = allTopics(d).find((x) => x.t.id === id);
  if (!hit) throw notFound("Topic");
  return hit;
}
function band(score: number) {
  return score >= 85 ? "mastered" : score >= 70 ? "competent" : score > 0 ? "developing" : "not_assessed";
}
function refreshProgress(r: S["RoadmapOut"]) {
  const ts = r.modules.flatMap((m) => m.topics);
  r.progress_percent = ts.length ? Math.round((ts.filter((t) => t.status === "completed").length / ts.length) * 100) : 0;
}
function cardIntervals(c: S["FlashcardOut"]) {
  const d = c.interval_days || 1;
  return { again: "< 10 min", hard: `${Math.max(1, Math.round(d * 1.2))}d`, good: `${Math.max(2, Math.round(d * 2.5))}d`, easy: `${Math.max(4, Math.round(d * 4))}d` };
}
function newCard(front: string, back: string, extra: Partial<S["FlashcardOut"]> = {}): S["FlashcardOut"] {
  const c: S["FlashcardOut"] = { id: uid(), deck: "default", front, back, language: "en", origin: "demo", topic_id: null, document_id: null, state: "new", due_at: now(), interval_days: 0, repetitions: 0, lapses: 0, last_reviewed_at: null, suspended: false, created_at: now(), ...extra };
  c.next_intervals = cardIntervals(c);
  return c;
}
function notify(d: Db, kind: string, title: string, body: string | null, data: Json = {}) {
  d.notifications.unshift({ id: uid(), kind, title, body, data, read_at: null, created_at: now() });
}
function job(d: Db, type: string, result: Json): S["JobAccepted"] {
  const j: S["JobOut"] = { id: uid(), job_type: type, status: "completed", stage: "done", progress: 100, result, error_code: null, error_message: null, retryable: false, attempts: 1, max_attempts: 3, created_at: now(), updated_at: now(), finished_at: now() };
  d.jobs.push(j);
  return { job_id: j.id, status: "queued", status_url: `/api/v1/jobs/${j.id}` };
}
function upNext(d: Db): S["UpNext"] | null {
  for (const g of d.goals) {
    const r = d.roadmaps.find((x) => x.id === g.active_roadmap_id);
    if (!r || g.status !== "active") continue;
    let day = 0;
    for (const m of r.modules)
      for (const t of m.topics) {
        day++;
        if (t.status !== "completed")
          return { goal_id: g.id, goal_title: g.title, topic_id: t.id, topic_title: t.title, module_title: m.title, estimated_minutes: t.estimated_minutes, day_number: day, plan_days: r.modules.reduce((n, mm) => n + mm.topics.length, 0) };
      }
  }
  return null;
}
function goalOut(d: Db, g: S["GoalOut"]) {
  return g;
}
function recommend(d: Db, topicId: string, goalId: string | null, score: number): S["NextStepOut"] {
  d.recs.forEach((r) => r.status === "pending" && (r.status = "superseded"));
  const next = upNext(d);
  const rec: S["RecommendationOut"] =
    score >= 70 && next
      ? { id: uid(), action: "start_topic", reason: `Ready for the next topic: “${next.topic_title}”.`, topic_id: next.topic_id, goal_id: goalId, evidence: {}, status: "pending", created_at: now() }
      : { id: uid(), action: "revise_topic", reason: `Review “${findTopic(d, topicId).t.title}”: your mastery is ${Math.round(score)}%, below the 70% competence line.`, topic_id: topicId, goal_id: goalId, evidence: {}, status: "pending", created_at: now() };
  d.recs.unshift(rec);
  return { id: rec.id, action: rec.action, reason: rec.reason, topic_id: rec.topic_id, goal_id: rec.goal_id, created_at: rec.created_at };
}

// ---------------------------------------------------------------- routes
type Handler = (m: RegExpMatchArray, body: Json, q: URLSearchParams) => unknown;
const routes: [string, RegExp, Handler][] = [];
const on = (method: string, path: string, h: Handler) => routes.push([method, new RegExp("^/api/v1" + path.replace(/\{[^}]+\}/g, "([^/]+)") + "$"), h]);

on("GET", "/users/me", () => load().profile);
on("PATCH", "/users/me", (_m, b) => {
  const d = load();
  const { onboarding_completed, ...rest } = b as Json & { onboarding_completed?: boolean };
  Object.assign(d.profile, rest, { updated_at: now() });
  if (onboarding_completed) d.profile.onboarding_completed_at = now();
  return d.profile;
});
// The demo has no real limits; show a plausible allowance so the Profile card renders.
on("GET", "/users/me/usage", () => {
  const midnight = new Date();
  midnight.setHours(24, 0, 0, 0);
  return {
    ai_generations: { used: 3, limit: 30, remaining: 27 },
    video_searches: { used: 1, limit: 10, remaining: 9 },
    ai_per_minute: 3,
    resets_at: midnight.toISOString(),
  };
});
on("DELETE", "/users/me", () => {
  resetDemo();
  return { deleted: true };
});

on("GET", "/goals", (_m, _b, q) => ({ items: load().goals.filter((g) => !q.get("status") || g.status === q.get("status")), next_cursor: null }));
on("POST", "/goals", (_m, b) => {
  const d = load();
  const minutes = Number(b.daily_minutes ?? d.profile.daily_minutes ?? 30);
  const g: S["GoalOut"] = { id: uid(), title: String(b.title), description: null, target_outcome: null, current_level: String(b.current_level ?? "beginner"), exam_target: null, target_date: (b.target_date as string) ?? null, daily_minutes: minutes, preferred_language: String(b.preferred_language ?? "en"), include_practice: true, status: "active", active_roadmap_id: null, created_at: now(), updated_at: now(), plan_days: planDays(minutes) };
  d.goals.unshift(g);
  return g;
});
const goal = (id: string) => {
  const g = load().goals.find((x) => x.id === id);
  if (!g) throw notFound("Goal");
  return g;
};
on("GET", "/goals/{id}", (m) => goalOut(load(), goal(m[1])));
on("PATCH", "/goals/{id}", (m, b) => Object.assign(goal(m[1]), b, { updated_at: now() }));
on("DELETE", "/goals/{id}", (m) => {
  const d = load();
  d.goals = d.goals.filter((g) => g.id !== m[1]);
  d.roadmaps = d.roadmaps.filter((r) => r.goal_id !== m[1]);
  return null;
});

on("POST", "/roadmaps/generate", (_m, b) => {
  const d = load();
  const g = goal(String(b.goal_id));
  const version = d.roadmaps.filter((r) => r.goal_id === g.id).length + 1;
  const r = buildRoadmap(g, version);
  if (b.instructions) r.summary = `${r.summary} Adjusted for: “${b.instructions}”.`;
  d.roadmaps.push(r);
  notify(d, "roadmap_ready", "Your roadmap is ready", `“${r.title}” is ready to review.`, { roadmap_id: r.id, goal_id: g.id });
  return job(d, "roadmap_generate", { roadmap_id: r.id, goal_id: g.id, version });
});
const roadmap = (id: string) => {
  const r = load().roadmaps.find((x) => x.id === id);
  if (!r) throw notFound("Roadmap");
  return r;
};
on("GET", "/roadmaps/{id}", (m) => roadmap(m[1]));
on("GET", "/goals/{id}/roadmap", (m) => {
  const d = load();
  const g = goal(m[1]);
  const r = d.roadmaps.find((x) => x.id === g.active_roadmap_id) ?? [...d.roadmaps].reverse().find((x) => x.goal_id === g.id);
  if (!r) throw new HttpError(404, "ROADMAP_NOT_FOUND", "This goal has no roadmap yet. Generate one to get started.");
  return r;
});
on("GET", "/goals/{id}/roadmaps", (m) =>
  load().roadmaps.filter((r) => r.goal_id === m[1]).reverse().map((r) => ({ id: r.id, version: r.version, status: r.status, title: r.title, origin: "ai", total_minutes: r.total_minutes, generated_at: r.generated_at, activated_at: r.activated_at })),
);
on("POST", "/roadmaps/{id}/activate", (m) => {
  const d = load();
  const r = roadmap(m[1]);
  d.roadmaps.filter((x) => x.goal_id === r.goal_id && x.status === "active").forEach((x) => (x.status = "archived"));
  r.status = "active";
  r.activated_at = now();
  goal(r.goal_id).active_roadmap_id = r.id;
  return r;
});
on("GET", "/topics/{id}", (m) => findTopic(load(), m[1]).t);
on("PATCH", "/topics/{id}/progress", (m, b) => {
  const { t, r } = findTopic(load(), m[1]);
  if (r.status !== "active") throw new HttpError(409, "ROADMAP_NOT_ACTIVE", "Start this roadmap to track progress on it.");
  t.status = String(b.status);
  if (b.status === "active") t.started_at ??= now();
  if (b.status === "completed") t.completed_at = now();
  refreshProgress(r);
  return t;
});

on("GET", "/topics/{id}/lesson", (m, _b, q) => {
  const l = [...load().lessons].reverse().find((x) => x.topic_id === m[1] && x.mode === (q.get("mode") ?? "standard"));
  if (!l) throw new HttpError(404, "LESSON_NOT_FOUND", "No lesson yet for this topic. Generate one to start.");
  return l;
});
on("POST", "/lessons/generate", (_m, b) => {
  const d = load();
  const l = lessonFor(findTopic(d, String(b.topic_id)).t, String(b.mode ?? "standard"));
  l.version = d.lessons.filter((x) => x.topic_id === l.topic_id && x.mode === l.mode).length + 1;
  d.lessons.push(l);
  return l;
});
on("POST", "/study-sessions", (_m, b) => {
  const d = load();
  const minutes = Math.max(1, Math.round((Date.parse(String(b.ended_at)) - Date.parse(String(b.started_at))) / 60000));
  d.sessions.push({ date: today(), minutes, topic_id: (b.topic_id as string) ?? null });
  return { id: uid(), activity_type: b.activity_type, topic_id: b.topic_id ?? null, goal_id: null, started_at: b.started_at, ended_at: b.ended_at, duration_seconds: minutes * 60 };
});

on("POST", "/assessments/generate", (_m, b) => {
  const d = load();
  const a = quizFor(findTopic(d, String(b.topic_id)).t, d);
  d.assessments.unshift(a);
  return a;
});
on("GET", "/assessments", () => {
  const d = load();
  return d.assessments.map((a) => {
    const done = Object.values(d.attempts).filter((x) => x.assessment_id === a.id && x.result);
    return { id: a.id, topic_id: a.topic_id, title: a.title, difficulty: a.difficulty, question_count: a.question_count, language: a.language, created_at: a.created_at, attempts: done.length, best_score: done.length ? Math.max(...done.map((x) => x.result!.score)) : null };
  });
});
const assessment = (id: string) => {
  const a = load().assessments.find((x) => x.id === id);
  if (!a) throw notFound("Quiz");
  return a;
};
on("GET", "/assessments/{id}", (m) => assessment(m[1]));
on("POST", "/assessments/{id}/attempts", (m) => {
  const id = uid();
  load().attempts[id] = { assessment_id: assessment(m[1]).id, started_at: now() };
  return { attempt_id: id, assessment_id: m[1], started_at: now() };
});
on("POST", "/assessments/{id}/submit", (m, b) => {
  const d = load();
  const a = assessment(m[1]);
  const att = d.attempts[String(b.attempt_id)];
  if (att?.result) return att.result;
  const responses = (b.responses as { question_id: string; answer: Key }[]) ?? [];
  const missed: Record<string, [number, number]> = {};
  const results = a.questions.map((q) => {
    const k = d.keys[q.id];
    const ans = responses.find((r) => r.question_id === q.id)?.answer ?? {};
    const ok = k.key.option_id ? ans.option_id === k.key.option_id : ans.value === k.key.value;
    for (const tag of k.tags) {
      missed[tag] ??= [0, 0];
      missed[tag][1]++;
      if (!ok) missed[tag][0]++;
    }
    return { question_id: q.id, position: q.position, type: q.type, prompt: q.prompt, your_answer: ans as Json, is_correct: ok, score_awarded: ok ? 1 : 0, points: 1, correct_answer: k.key as Json, explanation: k.explanation, feedback: null, concept_tags: k.tags };
  });
  const correct = results.filter((r) => r.is_correct).length;
  const score = Math.round((correct / results.length) * 100);
  const tid = a.topic_id!;
  const prev = d.mastery[tid];
  const mastery = prev == null ? score : Math.round(prev * 0.4 + score * 0.6);
  d.mastery[tid] = mastery;
  const { t, r } = findTopic(d, tid);
  t.mastery_score = mastery;
  t.mastery_band = band(mastery);
  const result: S["AttemptResultOut"] = {
    attempt_id: String(b.attempt_id), assessment_id: a.id, status: "submitted", score, points_awarded: correct, points_possible: results.length, correct_count: correct, question_count: results.length,
    started_at: att?.started_at ?? now(), submitted_at: now(), results,
    weak_concepts: Object.entries(missed).filter(([, [mi]]) => mi > 0).map(([concept, [mi, tot]]) => ({ concept, missed: mi, total: tot })),
    mastery: { topic_id: tid, mastery_score: mastery, band: band(mastery), confidence: 0.6, previous_score: prev ?? null },
    next_step: recommend(d, tid, r.goal_id, mastery),
  };
  // Missed questions come back as review cards (one per question), like the real API.
  const prefs = d.profile.preferences as { review_missed_questions?: boolean };
  let added = 0;
  if (prefs.review_missed_questions !== false) {
    for (const r of results.filter((x) => !x.is_correct)) {
      const q = a.questions.find((x) => x.id === r.question_id)!;
      const existing = d.cards.find((c) => (c as { source_question_id?: string }).source_question_id === q.id);
      if (existing) {
        existing.due_at = now();
      } else {
        const opts = (q.options ?? []) as { id: string; text: string }[];
        const letter = (i: number) => "ABCDEFGHIJ"[i];
        const front = opts.length ? `${q.prompt}\n\n${opts.map((o, i) => `${letter(i)}. ${o.text}`).join("\n")}` : `${q.prompt}\n\nTrue or false?`;
        const k = d.keys[q.id].key;
        const ci = opts.findIndex((o) => o.id === k.option_id);
        const answer = ci >= 0 ? `${letter(ci)}. ${opts[ci].text}` : k.value ? "True" : "False";
        d.cards.push({ ...newCard(front, `Answer: ${answer}\n\n${d.keys[q.id].explanation}`, { deck: "Missed questions", origin: "quiz_miss", topic_id: tid }), source_question_id: q.id } as S["FlashcardOut"]);
      }
      added++;
    }
  }
  result.review_cards_added = added;
  if (att) att.result = result;
  return result;
});

const distribution = (scores: (number | null | undefined)[]) => ({
  mastered: scores.filter((s) => (s ?? 0) >= 85).length,
  competent: scores.filter((s) => (s ?? 0) >= 70 && (s ?? 0) < 85).length,
  developing: scores.filter((s) => (s ?? 0) > 0 && (s ?? 0) < 70).length,
  not_assessed: scores.filter((s) => !s).length,
});
on("GET", "/analytics/overview", () => {
  const d = load();
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(Date.now() - (6 - i) * 86400000).toISOString().slice(0, 10);
    const minutes = d.sessions.filter((s) => s.date === date).reduce((n, s) => n + s.minutes, 0);
    return { date, minutes, active: minutes > 0 };
  });
  const days = new Set(d.sessions.filter((x) => x.minutes > 0).map((x) => x.date));
  const studiedToday = days.has(week[6].date);
  let streak = 0;
  for (let t = Date.now() - (studiedToday ? 0 : 86400000); days.has(new Date(t).toISOString().slice(0, 10)); t -= 86400000) streak++;
  let best = 0;
  for (const day of days) {
    let n = 0;
    for (let t = Date.parse(day); days.has(new Date(t).toISOString().slice(0, 10)); t -= 86400000) n++;
    best = Math.max(best, n);
  }
  const active = d.roadmaps.filter((r) => r.status === "active").flatMap((r) => r.modules.flatMap((m) => m.topics));
  const attempts = Object.values(d.attempts).filter((x) => x.result);
  return {
    has_data: d.sessions.length > 0 || attempts.length > 0, active_goals: d.goals.filter((g) => g.status === "active").length,
    study_minutes_today: week[6].minutes, study_minutes_7d: week.reduce((n, w) => n + w.minutes, 0), daily_goal_minutes: d.profile.daily_minutes, streak_days: streak, best_streak_days: best, studied_today: studiedToday, week,
    lessons_completed: active.filter((t) => t.status === "completed").length, topics_total: active.length, quizzes_taken: attempts.length,
    average_quiz_score: attempts.length ? attempts.reduce((n, x) => n + x.result!.score, 0) / attempts.length : null,
    cards_due: d.cards.filter((c) => Date.parse(c.due_at) <= Date.now()).length,
    cards_reviewed_7d: d.cards.filter((c) => c.last_reviewed_at && Date.parse(c.last_reviewed_at) > Date.now() - 7 * 86400000).length,
    mastery: distribution(active.map((t) => t.mastery_score)), up_next: upNext(d), generated_at: now(),
  };
});
on("GET", "/analytics/goals/{id}", (m) => {
  const d = load();
  const g = goal(m[1]);
  const r = d.roadmaps.find((x) => x.id === g.active_roadmap_id);
  const ts = r ? r.modules.flatMap((mm) => mm.topics) : [];
  const assessed = ts.filter((t) => t.mastery_score != null);
  return {
    goal_id: g.id, roadmap_id: r?.id ?? null, topics_total: ts.length, topics_completed: ts.filter((t) => t.status === "completed").length, progress_percent: r?.progress_percent ?? 0,
    minutes_planned: r?.total_minutes ?? 0, minutes_studied: d.sessions.reduce((n, s) => n + s.minutes, 0),
    average_mastery: assessed.length ? assessed.reduce((n, t) => n + (t.mastery_score ?? 0), 0) / assessed.length : null,
    mastery: distribution(ts.map((t) => t.mastery_score)),
    weakest_topics: assessed.filter((t) => (t.mastery_score ?? 0) < 70).map((t) => ({ topic_id: t.id, topic_title: t.title, mastery_score: t.mastery_score ?? 0, band: t.mastery_band ?? "developing", confidence: 0.6, questions_answered: 3, updated_at: now() })),
  };
});
on("GET", "/goals/{id}/mastery", () => []);
on("POST", "/goals/{id}/next-step", (m) => {
  const d = load();
  const next = upNext(d);
  const rec: S["RecommendationOut"] = next
    ? { id: uid(), action: "start_topic", reason: `Start “${next.topic_title}”.`, topic_id: next.topic_id, goal_id: m[1], evidence: {}, status: "pending", created_at: now() }
    : { id: uid(), action: "goal_complete", reason: "You've finished every topic in this roadmap.", topic_id: null, goal_id: m[1], evidence: {}, status: "pending", created_at: now() };
  d.recs.unshift(rec);
  return rec;
});
on("GET", "/recommendations", () => load().recs.filter((r) => r.status === "pending").slice(0, 5));
on("PATCH", "/recommendations/{id}", (m, b) => {
  const r = load().recs.find((x) => x.id === m[1]);
  if (!r) throw notFound("Recommendation");
  r.status = String(b.status);
  return r;
});

on("GET", "/flashcards/due", () => {
  const due = load().cards.filter((c) => !c.suspended && Date.parse(c.due_at) <= Date.now());
  return { items: due, due_count: due.filter((c) => c.state !== "new").length, new_count: due.filter((c) => c.state === "new").length };
});
on("GET", "/flashcards", () => load().cards);
on("POST", "/flashcards", (_m, b) => {
  const c = newCard(String(b.front), String(b.back));
  load().cards.push(c);
  return c;
});
on("POST", "/flashcards/generate", (_m, b) => {
  const d = load();
  const name = b.document_id ? d.docs.find((x) => x.id === b.document_id)?.title : b.topic_id ? findTopic(d, String(b.topic_id)).t.title : "this topic";
  const made = [
    newCard(`What is the first step in ${name}?`, "Write down what you know and what you need to find."),
    newCard("What does spaced review mean?", "Reviewing an idea again after growing gaps of time."),
    newCard("Why test yourself instead of re-reading?", "Recalling an idea makes it stick far better than reading it again."),
    newCard("What is a worked example?", "A problem solved step by step so you can copy the method."),
  ].map((c) => ({ ...c, topic_id: (b.topic_id as string) ?? null, document_id: (b.document_id as string) ?? null }));
  d.cards.push(...made);
  return made;
});
on("POST", "/flashcards/{id}/review", (m, b) => {
  const c = load().cards.find((x) => x.id === m[1]);
  if (!c) throw notFound("Card");
  const days = { again: 0, hard: Math.max(1, Math.round((c.interval_days || 1) * 1.2)), good: Math.max(2, Math.round((c.interval_days || 1) * 2.5)), easy: Math.max(4, Math.round((c.interval_days || 1) * 4)) }[String(b.rating) as "good"];
  c.interval_days = days;
  c.repetitions++;
  if (b.rating === "again") c.lapses++;
  c.state = "review";
  c.last_reviewed_at = now();
  c.due_at = new Date(Date.now() + (days ? days * 86400000 : 10 * 60000)).toISOString();
  c.next_intervals = cardIntervals(c);
  return { card: c, review_id: uid(), rating: b.rating, interval_days: days, next_due_at: c.due_at };
});

function addDoc(partial: Partial<S["DocumentOut"]>): S["DocumentCreatedOut"] {
  const d = load();
  const doc: S["DocumentOut"] = { id: uid(), kind: "note", source_type: "text", title: "Untitled", filename: null, mime_type: null, size_bytes: null, external_url: null, due_date: null, assignment_done: false, language: "en", status: "ready", failure_code: null, failure_message: null, page_count: null, chunk_count: 3, goal_id: null, metadata: {}, created_at: now(), updated_at: now(), ...partial };
  d.docs.unshift(doc);
  notify(d, "document_ready", "Your notes are saved", doc.title, { document_id: doc.id });
  return { document: doc, job_id: null };
}
on("GET", "/documents", () => ({ items: load().docs, next_cursor: null }));
on("POST", "/documents/text", (_m, b) => addDoc({ title: String(b.title), kind: String(b.kind ?? "note"), filename: "notes.txt", mime_type: "text/plain", size_bytes: String(b.text ?? "").length, due_date: (b.due_date as string) ?? null }));
on("POST", "/documents/link", (_m, b) => {
  const url = String(b.url);
  const yt = /youtube\.com|youtu\.be/.test(url);
  return addDoc({ title: (b.title as string) || url.replace(/^https?:\/\//, "").slice(0, 60), kind: yt ? "video" : "link", source_type: yt ? "youtube" : "url", external_url: url });
});
on("POST", "/documents/file", (_m, b) => {
  const f = b.file as File | undefined;
  const ext = (f?.name.split(".").pop() ?? "pdf").toLowerCase();
  return addDoc({ title: (b.title as string) || f?.name || "Upload", kind: String(b.kind ?? "note"), source_type: ext === "pdf" ? "pdf" : ext === "docx" ? "docx" : ["png", "jpg", "jpeg", "webp"].includes(ext) ? "image" : "text", filename: f?.name ?? null, size_bytes: f?.size ?? null, page_count: ext === "pdf" ? 3 : null, due_date: (b.due_date as string) || null });
});
const doc = (id: string) => {
  const x = load().docs.find((dd) => dd.id === id);
  if (!x) throw notFound("Document");
  return x;
};
on("GET", "/documents/{id}", (m) => doc(m[1]));
on("PATCH", "/documents/{id}", (m, b) => Object.assign(doc(m[1]), b, { updated_at: now() }));
on("DELETE", "/documents/{id}", (m) => {
  const d = load();
  d.docs = d.docs.filter((x) => x.id !== m[1]);
  return null;
});
on("POST", "/documents/{id}/retry", (m) => ({ document: Object.assign(doc(m[1]), { status: "ready" }), job_id: null }));
on("GET", "/documents/{id}/download", () => {
  throw new HttpError(404, "DEMO_NO_FILES", "Files aren't stored in the demo.");
});

// Study notes: sample interactive notes so the study view can be tried without the API.
const studyStore = (): Record<string, S["StudyGuideOut"]> => ((load() as unknown as { study?: Record<string, S["StudyGuideOut"]> }).study ??= {});
function studyGuide(id: string): S["StudyGuideOut"] {
  const d = doc(id);
  const all = studyStore();
  all[id] ??= {
    document_id: id, title: d.title, page_unit: "page", progress: { answers: {}, revised: [] },
    sections: ["Overview", "Key ideas", "Worked examples", "Common mistakes"].map((t, i) => ({
      id: `s${i + 1}`, position: i, title: t, first_page: i * 2 + 1, last_page: i * 2 + 2, status: "pending", notes: null,
    })),
  };
  return all[id];
}
const demoQ = (sid: string, n: number, level: 1 | 2 | 3): S["StudyQuestionOut"] => ({
  id: `${sid}q${n}`, level, prompt: `Sample ${["recall", "applied", "tricky"][level - 1]} question ${n + 1} on this section?`,
  options: ["A plausible wrong answer", "The right answer", "Another wrong answer", "A look-alike value"], answer_index: 1,
  explanation: "In the real app the explanation comes from your own note, with the page.", page: 1,
});
on("GET", "/documents/{id}/study", (m) => studyGuide(m[1]));
on("POST", "/documents/{id}/study/sections/{sid}", (m) => {
  const g = studyGuide(m[1]);
  const s = g.sections.find((x) => x.id === m[2]);
  if (!s) throw new HttpError(404, "NOT_FOUND", "That section doesn't exist.");
  s.status = "ready";
  s.notes ??= {
    summary: `A sample summary of “${s.title}”. In the real app this is written from your note, keeping its exact numbers and definitions.`,
    key_points: [
      { text: "The most testable fact in this section is highlighted.", page: s.first_page, exam_likely: true },
      { text: "Each key point is one fact or rule, with the page it came from.", page: s.first_page, exam_likely: false },
      { text: "Hide answers turns terms and values into a self-test.", page: s.last_page, exam_likely: false },
    ],
    terms: [{ term: "Module", definition: "Pitch circle diameter divided by the number of teeth.", page: s.first_page }],
    values: [{ label: "Sample limit", value: "25 mm", page: s.first_page }],
    steps: [], traps: ["Two look-alike values are easy to mix up."], memory_hooks: [],
    questions: [1, 2, 3].map((l, i) => demoQ(s.id, i, l as 1 | 2 | 3)),
  };
  save();
  return s;
});
on("POST", "/documents/{id}/study/sections/{sid}/questions", (m) => {
  const s = studyGuide(m[1]).sections.find((x) => x.id === m[2]);
  if (!s?.notes) throw new HttpError(409, "SECTION_NOT_WRITTEN", "Open this section first, then add questions.");
  const n = s.notes.questions.length;
  s.notes.questions.push(...[0, 1, 2].map((i) => demoQ(s.id, n + i, ((i % 3) + 1) as 1 | 2 | 3)));
  save();
  return s;
});
on("PATCH", "/documents/{id}/study/progress", (m, b) => {
  const g = studyGuide(m[1]);
  const a = b.answer as { question_id: string; choice: number } | undefined;
  const r = b.revised as { section_id: string; done: boolean } | undefined;
  if (a) g.progress.answers[a.question_id] = a.choice;
  if (r) g.progress.revised = [...g.progress.revised.filter((x) => x !== r.section_id), ...(r.done ? [r.section_id] : [])];
  save();
  return g.progress;
});

on("POST", "/ai/ask", (_m, b) => {
  const d = load();
  const ready = d.docs.filter((x) => x.status === "ready" && (!(b.document_ids as string[])?.length || (b.document_ids as string[]).includes(x.id)));
  if (!ready.length)
    return { answer: "I couldn't find anything about this in your sources yet.", grounded: false, citations: [], general_explanation: "Add your class notes to the Vault and I'll answer from them, with the page each answer came from.", coverage_note: "No notes in your Vault yet.", follow_up_questions: [], documents_searched: [], ai_generated: true };
  const src = ready[0];
  return {
    answer: `Sample answer for “${b.question}”. In the real app this is written only from your notes, and every claim links back to where it came from.`,
    grounded: true,
    citations: [{ document_id: src.id, document_title: src.title, chunk_id: uid(), page_number: src.page_count ? 1 : null, page_unit: src.page_count ? "page" : "none", section: null, snippet: "the passage from your notes that supports this answer" }],
    general_explanation: null, coverage_note: null, follow_up_questions: ["Can you give me an example?", "What's a common mistake here?"], documents_searched: ready.map((x) => x.id), ai_generated: true,
  };
});
on("GET", "/resources/recommendations", (_m, _b, q) => ({
  request_id: uid(), topic_id: q.get("topic_id"), generated_at: now(), results: [], next_actions: [],
  degraded: true, degraded_reason: "not_configured", last_refreshed_at: null,
} satisfies S["RecommendationResponse"]));

on("GET", "/resources/library", () => ({ items: [], next_cursor: null, collections: [] }));

on("POST", "/exports", (_m, b) => {
  const d = load();
  const body = `# StudyPilot ${String(b.export_type).replace(/_/g, " ")}\n\n${JSON.stringify({ goals: d.goals, roadmaps: d.roadmaps.map((r) => ({ title: r.title, modules: r.modules.map((mm) => ({ title: mm.title, topics: mm.topics.map((t) => t.title) })) })) }, null, 2)}\n`;
  const e: S["ExportOut"] = { id: uid(), export_type: String(b.export_type), format: "markdown", status: "completed", filename: `studypilot-${b.export_type}.md`, size_bytes: body.length, error_code: null, job_id: null, created_at: now(), completed_at: now(), download_url: "data:text/markdown;charset=utf-8," + encodeURIComponent(body), download_expires_in: 300 };
  d.exports.unshift(e);
  return e;
});
on("GET", "/exports", () => load().exports);
on("GET", "/exports/{id}", (m) => {
  const e = load().exports.find((x) => x.id === m[1]);
  if (!e) throw notFound("Export");
  return e;
});
on("GET", "/jobs/{id}", (m) => {
  const j = load().jobs.find((x) => x.id === m[1]);
  if (!j) throw notFound("Job");
  return j;
});

const shareCard = (d: Db, link: S["ShareLinkOut"]): S["ShareCardOut"] => {
  const g = goal(link.goal_id);
  const r = d.roadmaps.find((x) => x.id === g.active_roadmap_id);
  const ts = r ? r.modules.flatMap((mm) => mm.topics) : [];
  const done = ts.filter((t) => t.status === "completed").length;
  const days = new Set(d.sessions.map((x) => x.date));
  let streak = 0;
  for (let t = Date.now() - (days.has(today()) ? 0 : 86400000); days.has(new Date(t).toISOString().slice(0, 10)); t -= 86400000) streak++;
  return {
    learner_name: link.show_name ? (d.profile.display_name ?? "").split(" ")[0] || null : null, goal_title: g.title,
    progress_percent: ts.length ? Math.round((100 * done) / ts.length) : 0, topics_completed: done, topics_total: ts.length,
    minutes_studied: d.sessions.reduce((n, x) => n + x.minutes, 0), streak_days: streak, best_streak_days: Math.max(streak, 1),
    mastery: distribution(ts.map((t) => t.mastery_score)),
    modules: (r?.modules ?? []).map((mm) => ({ title: mm.title, topics_total: mm.topics.length, topics_completed: mm.topics.filter((t) => t.status === "completed").length })),
    started_at: g.created_at, updated_at: g.updated_at,
  };
};
on("GET", "/share-links", (_m, _b, q) => (load().shares ?? []).filter((x) => !q.get("goal_id") || x.goal_id === q.get("goal_id")));
on("POST", "/share-links", (_m, b) => {
  const d = load();
  d.shares ??= [];
  goal(String(b.goal_id));
  let link = d.shares.find((x) => x.goal_id === b.goal_id);
  if (!link) {
    const token = uid().replace(/-/g, "").slice(0, 22);
    link = { id: uid(), goal_id: String(b.goal_id), token, show_name: b.show_name !== false, view_count: 0, created_at: now(), url: `${location.origin}/s/${token}` };
    d.shares.push(link);
  }
  link.show_name = b.show_name !== false;
  return link;
});
on("DELETE", "/share-links/{id}", (m) => {
  const d = load();
  d.shares = (d.shares ?? []).filter((x) => x.id !== m[1]);
  return null;
});
on("GET", "/public/share/{token}", (m) => {
  const d = load();
  const link = (d.shares ?? []).find((x) => x.token === m[1]);
  if (!link) throw notFound("Progress card");
  return shareCard(d, link);
});

on("GET", "/notifications", () => ({ items: load().notifications, next_cursor: null }));
on("GET", "/notifications/unread-count", () => ({ unread: load().notifications.filter((n) => !n.read_at).length }));
on("PATCH", "/notifications/{id}", (m) => {
  const n = load().notifications.find((x) => x.id === m[1]);
  if (!n) throw notFound("Notification");
  n.read_at = now();
  return n;
});
on("POST", "/notifications/read-all", () => {
  load().notifications.forEach((n) => (n.read_at ??= now()));
  return null;
});
on("DELETE", "/notifications", () => {
  load().notifications = [];
  return null;
});

// Playlists, syllabus mapping and study groups need the real API; the demo shows their empty states.
on("GET", "/playlists", () => []);
on("GET", "/groups", () => []);
on("GET", "/syllabi", () => []);
on("GET", "/goals/{id}/syllabus", () => {
  throw new HttpError(404, "SYLLABUS_NOT_SET", "This goal has no syllabus yet.");
});

const json = (status: number, body: unknown) =>
  new Response(body === null ? null : JSON.stringify(body), { status: body === null ? 204 : status, headers: { "content-type": "application/json" } });

/** A `fetch` that answers StudyPilot API requests from the in-browser demo data. */
export async function demoFetch(input: Request): Promise<Response> {
  const url = new URL(input.url);
  const method = input.method.toUpperCase();
  let body: Json = {};
  const type = input.headers.get("content-type") ?? "";
  if (method !== "GET" && method !== "DELETE") {
    if (type.includes("application/json")) body = (await input.json().catch(() => ({}))) as Json;
    else if (type.includes("multipart/form-data")) body = Object.fromEntries((await input.formData()).entries());
  }
  // A short pause so loading states show the way they do against the real API.
  await new Promise((r) => setTimeout(r, method === "GET" ? 150 : 450));
  for (const [m, re, h] of routes) {
    if (m !== method) continue;
    const match = url.pathname.match(re);
    if (!match) continue;
    try {
      const out = h(match, body, url.searchParams);
      save();
      return json(method === "POST" ? 201 : 200, out);
    } catch (e) {
      if (e instanceof HttpError) return json(e.status, { success: false, error: { code: e.code, message: e.message, retryable: false, correlation_id: "demo" } });
      throw e;
    }
  }
  return json(404, { success: false, error: { code: "NOT_IN_DEMO", message: "This isn't available in the demo.", retryable: false, correlation_id: "demo" } });
}
