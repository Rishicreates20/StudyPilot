import type { LessonOutlineProps } from "../types";
import { cx } from "../utils";
import { Icon } from "../core/Icon";

/** Desktop app. The lesson's sections: done ones get a check, the one being read is highlighted. */
export function LessonOutline({ items, active, onSelect, className }: LessonOutlineProps) {
  return (
    <ol className={cx("sp-outline", className)}>
      {items.map((it, i) => {
        const st = it.status || (it.id === active ? "active" : "upcoming");
        return (
          <li key={it.id || i} data-status={st}>
            <a
              href={it.href || "#" + (it.id || "")}
              className="sp-focus"
              aria-current={st === "active" ? "true" : undefined}
              onClick={onSelect ? (e) => { e.preventDefault(); onSelect(it.id); } : undefined}
            >
              <span className="sp-outline__dot" aria-hidden>{st === "done" ? <Icon name="check" size={12} strokeWidth={3} /> : null}</span>
              <span>{it.label}</span>
              {st === "done" ? <span className="sp-sr"> (read)</span> : null}
            </a>
          </li>
        );
      })}
    </ol>
  );
}
