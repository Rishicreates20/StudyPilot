import type { PersonaTagProps } from "../types";
import { cx } from "../utils";

export function PersonaTag({ tone = "lilac", pointer = "none", children, className }: PersonaTagProps) {
  return (
    <span className={cx("sp-persona", "sp-persona--" + tone, className)}>
      {pointer !== "none" ? (
        <svg className={"sp-persona__ptr sp-persona__ptr--" + pointer} viewBox="0 0 18 18" aria-hidden>
          <path d="M17 1 2 6.5l6.2 2.2L10.5 15Z" />
        </svg>
      ) : null}
      {children}
    </span>
  );
}
