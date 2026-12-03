import type { CalloutProps, IconName } from "../types";
import { cx } from "../utils";
import { Icon } from "./Icon";

const CALLOUT: Record<NonNullable<CalloutProps["tone"]>, [IconName, string]> = {
  objective: ["target", "What you'll learn"],
  mistake: ["circle-alert", "Common mistakes"],
  tip: ["lightbulb", "Worked example"],
};

/** Tinted aside (no coloured side-border). */
export function Callout({ tone = "objective", title, icon, children, className }: CalloutProps) {
  const t = CALLOUT[tone];
  return (
    <aside className={cx("sp-callout", "sp-callout--" + tone, className)}>
      <div className="sp-callout__head"><Icon name={icon || t[0]} size={18} />{title || t[1]}</div>
      {children}
    </aside>
  );
}
