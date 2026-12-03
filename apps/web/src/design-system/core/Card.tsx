import { createElement } from "react";
import type { CardProps } from "../types";
import { cx } from "../utils";

/** White card on a panel or canvas. */
export function Card({ surface, padding, as = "div", className, children, ...rest }: CardProps) {
  return createElement(
    as,
    { ...rest, className: cx("sp-card", surface && surface !== "flat" && "sp-card--" + surface, padding === "sm" && "sp-card--sm", className) },
    children,
  );
}
