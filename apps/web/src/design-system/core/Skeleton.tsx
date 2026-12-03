import type { SkeletonProps } from "../types";
import { cx } from "../utils";

export function Skeleton({ width, height, radius, className }: SkeletonProps) {
  return <span className={cx("sp-skel", className)} aria-hidden style={{ width: width || "100%", height: height || 16, borderRadius: radius }} />;
}
