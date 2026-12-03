import type { FocusPillProps } from "../types";
import { cx } from "../utils";

/** App only. Reading timer in the lesson reader. */
export function FocusPill({ time, paused, className }: FocusPillProps) {
  return (
    <span className={cx("sp-focus-pill", className)} data-paused={paused ? "true" : undefined} role="timer" aria-label={(paused ? "Paused at " : "Reading for ") + time}>
      <span className="sp-focus-pill__dot" aria-hidden />
      {time}
      {paused ? <span className="sp-focus-pill__state">Paused</span> : null}
    </span>
  );
}
