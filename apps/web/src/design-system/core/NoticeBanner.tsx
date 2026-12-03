import type { IconName, NoticeBannerProps } from "../types";
import { cx } from "../utils";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";

const NOTICE_ICON: Record<NonNullable<NoticeBannerProps["tone"]>, IconName> = { info: "info", success: "check", offline: "cloud-off", error: "circle-alert" };

/** Errors interrupt (role="alert"); everything else is polite. */
export function NoticeBanner({ tone = "info", title, icon, onDismiss, children, className }: NoticeBannerProps) {
  return (
    <div className={cx("sp-notice", "sp-notice--" + tone, className)} role={tone === "error" ? "alert" : "status"}>
      <Icon name={icon || NOTICE_ICON[tone]} size={18} />
      <div className="sp-notice__body">
        {title ? <strong className="sp-notice__title">{title}</strong> : null}
        {children}
      </div>
      {onDismiss ? <IconButton icon="x" label="Dismiss" size="sm" className="sp-notice__close" onClick={onDismiss} /> : null}
    </div>
  );
}
