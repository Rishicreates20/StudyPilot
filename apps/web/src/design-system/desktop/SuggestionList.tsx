import type { SuggestionListProps } from "../types";
import { cx } from "../utils";
import { Icon } from "../core/Icon";
import { Illustration } from "../core/Illustration";

/** Desktop app (right rail). Three or four next steps, each saying why it's suggested. */
export function SuggestionList({ items, title, hideTitle, className }: SuggestionListProps) {
  return (
    <section className={cx("sp-suggest", className)} aria-label={title || "Suggestions"}>
      {hideTitle ? null : <h3 className="sp-rail__title"><Icon name="sparkles" size={16} />{title || "Suggested for you"}</h3>}
      <ul>
        {items.map((it, i) => (
          <li key={i}>
            <a href={it.href || "#"} className="sp-suggest__item sp-focus" onClick={it.onClick}>
              <Illustration name={it.illustration || "book"} size={40} background={false} />
              <span className="sp-suggest__text">
                <span className="sp-suggest__kind">{it.kind}</span>
                <strong>{it.title}</strong>
                {it.reason ? <small>{it.reason}</small> : null}
              </span>
              <Icon name="chevron-right" size={16} />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
