import type { ToastProps } from "../types";
import { cx } from "../utils";
import { Icon } from "./Icon";

export function Toast({ tone = "success", icon, actionLabel, onAction, children, className }: ToastProps) {
  return (
    <div className={cx("sp-toast", "sp-toast--" + tone, className)} role={tone === "error" ? "alert" : "status"}>
      <Icon name={icon || (tone === "error" ? "circle-alert" : tone === "info" ? "info" : "circle-check")} size={18} />
      <span style={{ flex: 1 }}>{children}</span>
      {actionLabel ? <button type="button" className="sp-toast__action sp-focus" onClick={onAction}>{actionLabel}</button> : null}
    </div>
  );
}
