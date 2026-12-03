import type { IconButtonProps } from "../types";
import { cx } from "../utils";
import { Icon } from "./Icon";

/** Icon-only button; `label` is its accessible name and tooltip. */
export function IconButton({ icon, label, variant = "ghost", size, className, type, ...rest }: IconButtonProps) {
  return (
    <button
      {...rest}
      type={type || "button"}
      aria-label={label}
      title={label}
      className={cx("sp-iconbtn", "sp-iconbtn--" + variant, size === "sm" && "sp-iconbtn--sm", className)}
    >
      <Icon name={icon} size={size === "sm" ? 16 : 18} />
    </button>
  );
}
