export type TileKind = "mastered" | "competent" | "developing" | "done" | "next" | "later";

export interface PlanTile {
  id: string;
  kind: TileKind;
  /** Quiz score, for finished topics that have one. */
  score?: number;
  height: number;
}

interface TopicLike {
  id: string;
  status: string;
  mastery_score?: number | null;
}

const band = (score: number): TileKind => (score >= 85 ? "mastered" : score >= 70 ? "competent" : "developing");

/** One tile per topic, grouped by module. The next topic is the active one, or else the first unfinished one. */
export function planTiles(modules: { topics: TopicLike[] }[]): PlanTile[][] {
  const all = modules.flatMap((m) => m.topics);
  const next = all.find((t) => t.status === "active") ?? all.find((t) => t.status !== "completed");
  return modules.map((m) =>
    m.topics.map((t) => {
      if (t.id === next?.id) return { id: t.id, kind: "next", height: 16 };
      if (t.status !== "completed") return { id: t.id, kind: "later", height: 8 };
      // A 0 means "not assessed" in the API, not a failed quiz.
      if (!t.mastery_score) return { id: t.id, kind: "done", height: 16 };
      const score = Math.min(100, Math.round(t.mastery_score));
      return { id: t.id, kind: band(score), score, height: 16 + Math.round(score * 0.32) };
    }),
  );
}

/** What the block colours and heights show, in words, for screen readers. */
export function scoreSummary(tiles: PlanTile[]): string {
  const count = (kind: TileKind) => tiles.filter((t) => t.kind === kind).length;
  const parts = ([["mastered", "mastered"], ["competent", "competent"], ["developing", "developing"], ["done", "done without a quiz"]] as const)
    .map(([kind, words]) => [count(kind), words] as const)
    .filter(([n]) => n > 0)
    .map(([n, words]) => `${n} ${words}`);
  return `Quiz results: ${parts.join(", ")}.`;
}
