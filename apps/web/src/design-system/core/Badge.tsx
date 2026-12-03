import type { BadgeProps } from "../types";
import { cx } from "../utils";
import { Icon } from "./Icon";

export function Badge({ tone = "neutral", icon, className, children, ...rest }: BadgeProps) {
  return (
    <span {...rest} className={cx("sp-badge", "sp-badge--" + tone, className)}>
      {icon ? <Icon name={icon} size={14} /> : null}
      {children}
    </span>
  );
}
