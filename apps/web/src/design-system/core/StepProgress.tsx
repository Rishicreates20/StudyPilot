import type { StepProgressProps } from "../types";
import { cx } from "../utils";

export function StepProgress({ steps = 3, current = 1, label, className }: StepProgressProps) {
  return (
    <div
      className={cx("sp-steps", className)}
      role="progressbar"
      aria-valuemin={1}
      aria-valuemax={steps}
      aria-valuenow={current}
      aria-label={label || `Question ${current} of ${steps}`}
    >
      {Array.from({ length: steps }, (_, k) => k + 1).map((i) => (
        <span key={i} data-done={i < current ? "true" : undefined} data-current={i === current ? "true" : undefined} />
      ))}
    </div>
  );
}
