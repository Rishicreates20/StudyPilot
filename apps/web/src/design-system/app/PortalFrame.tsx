import type { PortalFrameProps } from "../types";
import { cx } from "../utils";

/** App only. Edge-to-edge under 640px; a 440px framed phone from 640px. */
export function PortalFrame({ framed, height, children, className }: PortalFrameProps) {
  return <div className={cx("sp-portal", framed !== false && "sp-portal--framed", className)} style={{ height }}>{children}</div>;
}
