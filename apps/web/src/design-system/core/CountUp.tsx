"use client";
import { useEffect, useState } from "react";
import type { CountUpProps } from "../types";
import { cx, prefersReducedMotion } from "../utils";

/** Counts a headline number up (900ms ease-out). Shows the final value at once under reduced motion. */
export function CountUp({ value, from = 0, duration = 900, decimals = 0, prefix = "", suffix = "", className }: CountUpProps) {
  const to = Number(value) || 0;
  const [shown, setShown] = useState(() => (prefersReducedMotion() ? to : from));
  useEffect(() => {
    if (prefersReducedMotion()) {
      setShown(to);
      return;
    }
    let start: number | null = null;
    let raf = 0;
    const step = (t: number) => {
      if (start === null) start = t;
      const p = Math.min(1, (t - start) / duration);
      const e = 1 - Math.pow(1 - p, 3);
      setShown(from + (to - from) * e);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- same as the package: restart only when the target changes
  }, [to]);
  return (
    <span className={cx("sp-count", className)} aria-label={prefix + to.toFixed(decimals) + suffix}>
      <span aria-hidden>{prefix + shown.toFixed(decimals) + suffix}</span>
    </span>
  );
}
