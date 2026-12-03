import type { AnchorHTMLAttributes } from "react";
import type { ButtonProps } from "../types";
import { cx } from "../utils";
import { Icon } from "./Icon";

/** Pill button. One primary per screen; `size="lg"` + `fullWidth` for the thumb-zone action. With `href` it renders a link. */
export function Button({ variant = "primary", size = "md", icon, iconEnd, fullWidth, loading, className, children, href, type, ...rest }: ButtonProps) {
  const iconSize = size === "lg" ? 18 : 16;
  const cls = cx("sp-btn", "sp-btn--" + variant, size !== "md" && "sp-btn--" + size, fullWidth && "sp-btn--full", className);
  const content = (
    <>
      {loading ? <Icon name="refresh-cw" size={iconSize} className="sp-spin" /> : icon ? <Icon name={icon} size={iconSize} /> : null}
      {children}
      {iconEnd && !loading ? <Icon name={iconEnd} size={iconSize} /> : null}
    </>
  );
  if (href) {
    const a = rest as AnchorHTMLAttributes<HTMLAnchorElement>;
    return (
      <a {...a} href={href} className={cls} aria-busy={loading || undefined}>
        {content}
      </a>
    );
  }
  return (
    <button {...rest} type={type || "button"} className={cls} disabled={loading ? true : rest.disabled} aria-busy={loading || undefined}>
      {content}
    </button>
  );
}
