import { createElement } from "react";
import type { PanelProps } from "../types";
import { cx } from "../utils";

/** 32px-radius ground for steps, heroes and headers. `sage` is the signature tone. */
export function Panel({ tone = "sage", title, eyebrow, description, actions, as = "section", className, children, headingLevel = 2, ...rest }: PanelProps) {
  const hasHead = title || eyebrow || actions;
  return createElement(
    as,
    { ...rest, className: cx("sp-panel", "sp-panel--" + tone, className) },
    hasHead ? (
      <div className="sp-panel__head">
        <div>
          {eyebrow ? <p className="sp-panel__eyebrow">{eyebrow}</p> : null}
          {title ? createElement("h" + headingLevel, { className: "sp-panel__title" }, title) : null}
          {description ? <p className="sp-panel__desc">{description}</p> : null}
        </div>
        {actions || null}
      </div>
    ) : null,
    children,
  );
}
