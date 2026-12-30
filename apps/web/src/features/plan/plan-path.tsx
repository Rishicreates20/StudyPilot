"use client";

import type { CSSProperties } from "react";
import { Illustration } from "@/components/ds";
import type { Roadmap } from "@/lib/api/types";
import { plural } from "@/lib/format";
import { planTiles, scoreSummary } from "./tiles";

/**
 * The learner's own plan as a row of blocks, one per topic, the flat sibling of the homepage's plan board: a finished
 * topic stands as tall as its quiz score, the next one is cobalt with the paper plane over it, the rest lie flat.
 * `modules` is undefined while the roadmap loads, which keeps the row's height so nothing below it moves.
 */
export function PlanPath({ modules }: { modules?: Roadmap["modules"] }) {
  const groups = planTiles(modules ?? []);
  const tiles = groups.flat();
  const done = tiles.filter((t) => t.kind !== "next" && t.kind !== "later").length;
  const scored = tiles.some((t) => t.score !== undefined);
  const caption = modules ? `${done} of ${plural(tiles.length, "topic")} done` : "Loading your plan…";
  return (
    <figure className="app-path" data-dense={tiles.length > 24 ? "true" : undefined}>
      <div className="app-path__row" aria-hidden>
        {groups.map((group, g) => (
          <span key={g} className="app-path__module" style={{ flexGrow: group.length }}>
            {group.map((t) => (
              <span key={t.id} className={`app-path__tile app-path__tile--${t.kind}`} style={{ "--h": `${t.height}px` } as CSSProperties}>
                {t.kind === "next" ? <span className="app-path__plane"><Illustration name="plane" size={44} background={false} /></span> : null}
              </span>
            ))}
          </span>
        ))}
      </div>
      <figcaption>
        <strong>{caption}</strong>
        {scored ? <span className="app-sr">{scoreSummary(tiles)}</span> : null}
        {scored ? <span>Block height is your quiz score</span> : null}
      </figcaption>
    </figure>
  );
}
