import type { ProgressBarProps } from "../types";
import { clampPercent, cx } from "../utils";

export function ProgressBar({ value, label, showValue, tone, thin, className, ...aria }: ProgressBarProps & { "aria-label"?: string }) {
  const v = clampPercent(value);
  return (
    <div className={cx("sp-bar", className)}>
      {label || showValue !== false ? (
        <div className="sp-bar__row">
          <span className="sp-bar__label">{label}</span>
          {showValue !== false ? <span className="sp-bar__value">{Math.round(v)}%</span> : null}
        </div>
      ) : null}
      <div
        className={cx("sp-bar__track", thin && "sp-bar__track--thin")}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(v)}
        aria-label={typeof label === "string" ? label : aria["aria-label"]}
      >
        <span className={cx("sp-bar__fill", tone && "sp-fill--" + tone)} style={{ width: v + "%" }} />
      </div>
    </div>
  );
}
