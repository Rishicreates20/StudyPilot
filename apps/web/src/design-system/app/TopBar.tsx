import type { TopBarProps } from "../types";
import { cx } from "../utils";
import { IconButton } from "../core/IconButton";

/** App only. Screen title (the page's one h1) with back and actions. */
export function TopBar({ title, onBack, backLabel, leading, actions, className }: TopBarProps) {
  return (
    <header className={cx("sp-topbar", className)}>
      {onBack ? <IconButton icon="chevron-left" label={backLabel || "Back"} onClick={onBack} /> : null}
      {leading || null}
      {title ? <h1 className="sp-topbar__title">{title}</h1> : <span style={{ flex: 1 }} />}
      {actions ? <div className="sp-topbar__actions">{actions}</div> : null}
    </header>
  );
}
