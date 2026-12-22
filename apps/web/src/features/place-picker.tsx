"use client";

import { useId } from "react";
import { useQueries } from "@tanstack/react-query";
import { fetchCurrentRoadmap, qk, useGoals } from "@/lib/api/queries";
import type { DocumentItem } from "@/lib/api/types";

/** Where a source belongs: a topic (which brings its goal), a whole goal, or nowhere yet. */
export interface Place {
  goal_id: string | null;
  topic_id: string | null;
}
export const NO_PLACE: Place = { goal_id: null, topic_id: null };

/** The learner's current goals with the topics on each one's roadmap. */
export function useGoalTopics() {
  const goals = useGoals();
  const live = (goals.data ?? []).filter((g) => g.status !== "archived");
  const roadmaps = useQueries({ queries: live.map((g) => ({ queryKey: qk.roadmap(g.id), queryFn: () => fetchCurrentRoadmap(g.id) })) });
  return live.map((goal, i) => ({ goal, topics: roadmaps[i].data?.modules.flatMap((m) => m.topics) ?? [] }));
}
type GoalTopics = ReturnType<typeof useGoalTopics>;

/** "Index laws" or "Algebra (whole goal)": what to call a source's place on its card. */
export function placeLabel(list: GoalTopics, d: Pick<DocumentItem, "goal_id" | "topic_id">): string | null {
  for (const { goal, topics } of list) {
    const t = d.topic_id ? topics.find((x) => x.id === d.topic_id) : null;
    if (t) return t.title;
    if (!d.topic_id && goal.id === d.goal_id) return `${goal.title} (whole goal)`;
  }
  return null;
}

/** One menu for both: each goal, then its topics. */
export function PlacePicker({ value, onChange, disabled }: { value: Place; onChange: (p: Place) => void; disabled?: boolean }) {
  const id = useId();
  const list = useGoalTopics();
  const current = value.topic_id ? `t:${value.topic_id}` : value.goal_id ? `g:${value.goal_id}` : "";
  // A topic from an older version of the roadmap isn't in the list, but the menu must still show that one is set.
  const known = !current || list.some(({ goal, topics }) => current === `g:${goal.id}` || topics.some((t) => current === `t:${t.id}`));
  return (
    <div className="sp-field">
      <label className="sp-field__label" htmlFor={id}>Which topic is it for?</label>
      <div className="sp-input">
        <select
          id={id}
          className="app-select"
          value={current}
          disabled={disabled}
          aria-describedby={`${id}-hint`}
          onChange={(e) => {
            const v = e.target.value;
            const owner = list.find(({ topics }) => topics.some((t) => `t:${t.id}` === v));
            onChange(v.startsWith("t:") ? { topic_id: v.slice(2), goal_id: owner?.goal.id ?? null } : { topic_id: null, goal_id: v ? v.slice(2) : null });
          }}
        >
          <option value="">No topic yet</option>
          {known ? null : <option value={current}>A topic from an earlier plan</option>}
          {list.map(({ goal, topics }) => (
            <optgroup key={goal.id} label={goal.title}>
              <option value={`g:${goal.id}`}>Whole goal: {goal.title}</option>
              {topics.map((t) => <option key={t.id} value={`t:${t.id}`}>{t.title}</option>)}
            </optgroup>
          ))}
        </select>
      </div>
      <span className="sp-field__hint" id={`${id}-hint`}>{list.length ? "It shows up on that topic's lesson" : "Set a goal first to file sources under its topics"}</span>
    </div>
  );
}
