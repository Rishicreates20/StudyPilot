import type { RoadmapProps } from "../types";
import { cx } from "../utils";
import { Icon } from "./Icon";
import { MasteryBadge } from "./MasteryBadge";

/** Modules of day-numbered topics; the active one can hold its action card. */
export function Roadmap({ modules = [], className }: RoadmapProps) {
  let day = 0;
  return (
    <div className={cx("sp-road", className)}>
      {modules.map((m, mi) => (
        <section key={mi} aria-label={m.title}>
          <h3 className="sp-road__module">{m.title}<small>Module {mi + 1}</small></h3>
          <ol>
            {(m.topics || []).map((t) => {
              day++;
              const st = t.status || "upcoming";
              const word = st === "completed" ? "completed" : st === "active" ? "in progress" : "upcoming";
              return (
                <li key={day} data-status={st}>
                  <span className={"sp-node sp-node--" + st} aria-hidden>
                    {st === "completed" ? <Icon name="check" size={16} strokeWidth={2.5} /> : day}
                  </span>
                  <div className="sp-road__body">
                    <p className="sp-road__title"><span className="sp-sr">Day {day}, {word}: </span>{t.title}</p>
                    <div className="sp-road__meta">
                      <span>Day {day}</span>
                      {t.minutes ? <span>· {t.minutes} min</span> : null}
                      {st === "completed" && t.score != null ? <MasteryBadge score={t.score} /> : null}
                    </div>
                    {st === "active" && t.action ? <div className="sp-road__card">{t.action}</div> : null}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
