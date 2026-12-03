import type { KeyTermsProps } from "../types";
import { cx } from "../utils";
import { Icon } from "../core/Icon";

/** Core (reader box). Terms in bold with a one-sentence definition, in two columns. */
export function KeyTerms({ terms, title, className }: KeyTermsProps) {
  return (
    <section className={cx("sp-terms", className)} aria-label={title || "Key terms"}>
      <h3 className="sp-terms__title"><Icon name="book-marked" size={18} />{title || "Key terms"}</h3>
      <dl>
        {terms.map(([term, def]) => (
          <div key={term}><dt>{term}</dt><dd>{def}</dd></div>
        ))}
      </dl>
    </section>
  );
}
