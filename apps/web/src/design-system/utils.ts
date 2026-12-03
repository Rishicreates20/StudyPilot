import type * as React from "react";
import { useId } from "react";

/** Joins truthy class names. */
export function cx(...parts: (string | false | null | undefined | 0)[]): string {
  return parts.filter(Boolean).join(" ");
}

/** True when the learner asked the OS for reduced motion. Safe on the server (returns false). */
export function prefersReducedMotion(): boolean {
  try {
    return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export function clampPercent(v: number | null | undefined): number {
  return Math.max(0, Math.min(100, v || 0));
}

/** A stable id for label/aria wiring: the caller's id if given, else an SSR-safe generated one. */
export function useFieldId(given?: string): string {
  const generated = useId();
  return given || "sp-" + generated.replace(/[^a-zA-Z0-9_-]/g, "");
}

/** CSS custom properties are allowed in inline styles. */
export type CSSVars = React.CSSProperties & Record<`--${string}`, string | number>;
