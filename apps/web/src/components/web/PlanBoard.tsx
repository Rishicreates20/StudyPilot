"use client";

import { useRef, type CSSProperties, type PointerEvent } from "react";
import { Chip, Illustration, planDays } from "@/components/ds";

/** Example quiz scores for the first finished days (5 questions, so steps of 20%). */
const DONE = [100, 80, 100, 60, 80, 100];

function level(score: number) {
  return score >= 85 ? "mastered" : score >= 70 ? "competent" : "developing";
}

/** Columns that keep the board roughly 3:2 whatever the plan length (10–60 days). */
function columns(days: number) {
  return Math.min(10, Math.max(5, Math.round(Math.sqrt(days * 1.6))));
}

/**
 * The hero's 3D moment: a plan laid out on the desk, one tile per day. Finished days stand up as
 * blocks as tall as that day's quiz score, coloured by mastery; today is the cobalt tile with the
 * paper plane over it; the rest lie flat. Changing the minutes rebuilds the board with the same
 * planDays() the app uses.
 */
export function PlanBoard({ minutes, onMinutes }: { minutes: number; onMinutes: (n: number) => void }) {
  const days = planDays(minutes);
  const cols = columns(days);
  const today = DONE.length;
  const stage = useRef<HTMLDivElement>(null);

  // A small turn toward the pointer, so the board reads as an object. Off under reduced motion (CSS).
  const tilt = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    stage.current?.style.setProperty("--turn", `${(x * 14).toFixed(2)}deg`);
    stage.current?.style.setProperty("--lean", `${(-y * 8).toFixed(2)}deg`);
  };
  const rest = () => {
    stage.current?.style.removeProperty("--turn");
    stage.current?.style.removeProperty("--lean");
  };

  return (
    <figure className="sp-board" aria-label={`Example plan: ${days} days at ${minutes} minutes a day, day ${today + 1} today`}>
      <div className="sp-board__view" onPointerMove={tilt} onPointerLeave={rest} aria-hidden>
        <div className="sp-board__stage" ref={stage}>
          <div className="sp-board__slab" style={{ "--cols": cols } as CSSProperties}>
            {Array.from({ length: days }, (_, i) => {
              const score = DONE[i];
              const kind = score !== undefined ? level(score) : i === today ? "today" : "later";
              const h = score !== undefined ? score * 0.5 - 6 : i === today ? 6 : 2;
              return (
                <div key={i} className={`sp-day sp-day--${kind}`} style={{ "--h": `${h}px` } as CSSProperties}>
                  <span className="sp-day__top" />
                  <span className="sp-day__s" />
                  <span className="sp-day__w" />
                  {i === today ? (
                    <span className="sp-day__plane"><Illustration name="plane" size={72} background={false} /></span>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <figcaption className="sp-board__bar">
        <div className="sp-board__chips" role="group" aria-label="Minutes a day">
          {[15, 30, 45, 60].map((m) => (
            <Chip key={m} selected={m === minutes} onClick={() => onMinutes(m)}>{m} min</Chip>
          ))}
        </div>
        <p className="sp-board__caption" aria-live="polite">
          <strong>{days} days</strong> of engineering drawing · blocks are quiz scores
        </p>
      </figcaption>
    </figure>
  );
}
