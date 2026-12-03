"use client";

import { Badge, Illustration, Logo, Panel, ProgressBar, ProgressRing, StatCard } from "@/components/ds";
import type { ShareCard } from "@/lib/api/types";
import { minutesLabel, plural } from "@/lib/format";

/** The read-only progress card a learner shares. Used by the public page and the share sheet's preview. */
export function ShareCardView({ card, compact = false }: { card: ShareCard; compact?: boolean }) {
  const who = card.learner_name ? `${card.learner_name} is learning` : "Learning";
  const modules = compact ? card.modules.slice(0, 3) : card.modules;
  return (
    <div className="app-stack">
      <Panel
        tone="sage"
        eyebrow={who}
        title={<span style={{ display: "block", maxWidth: "68%" }}>{card.goal_title}</span>}
        style={{ position: "relative", overflow: "visible" }}
      >
        <div style={{ position: "absolute", top: -18, right: 4 }} aria-hidden>
          <Illustration name="plane" size={compact ? 96 : 120} animated float />
        </div>
        <div className="app-row" style={{ gap: 18, alignItems: "center" }}>
          <ProgressRing value={card.progress_percent} size={compact ? 84 : 104} label="Roadmap progress" sublabel="done" />
          <div className="app-stack app-stack--sm" style={{ flex: 1 }}>
            <strong>{card.topics_completed} of {plural(card.topics_total, "topic")} complete</strong>
            <span className="app-caption app-muted">{minutesLabel(card.minutes_studied)} studied</span>
            <div className="app-row" style={{ gap: 6, flexWrap: "wrap" }}>
              {card.mastery.mastered ? <Badge tone="mastered">{`${card.mastery.mastered} mastered`}</Badge> : null}
              {card.mastery.competent ? <Badge tone="competent">{`${card.mastery.competent} competent`}</Badge> : null}
            </div>
          </div>
        </div>
      </Panel>
      <div className="app-grid-2">
        <StatCard illustration="trophy" size={52} value={plural(card.streak_days, "day")} label="Current streak" />
        <StatCard illustration="target" size={52} tone="sun" value={plural(card.best_streak_days, "day")} label="Best streak" />
      </div>
      {modules.length ? (
        <div className="app-stack app-stack--sm">
          {modules.map((m) => (
            <ProgressBar
              key={m.title}
              value={m.topics_total ? (100 * m.topics_completed) / m.topics_total : 0}
              label={m.title}
              tone={m.topics_total && m.topics_completed === m.topics_total ? "mastered" : "primary"}
            />
          ))}
          {compact && card.modules.length > modules.length ? (
            <span className="app-caption app-muted">and {plural(card.modules.length - modules.length, "more module")}</span>
          ) : null}
        </div>
      ) : null}
      <div className="app-row app-row--between" style={{ alignItems: "center" }}>
        <Logo size="sm" />
        <span className="app-caption app-muted">Your goals. Your roadmap. Your progress.</span>
      </div>
    </div>
  );
}
