import type { ChipProps } from "../types";
import { cx } from "../utils";
import { Icon } from "./Icon";

/** Toggle pill; selected = sun fill. */
export function Chip({ selected, icon, className, children, ...rest }: ChipProps) {
  return (
    <button {...rest} type="button" aria-pressed={!!selected} className={cx("sp-chip", className)}>
      {icon ? <Icon name={icon} size={16} /> : null}
      {children}
    </button>
  );
}
