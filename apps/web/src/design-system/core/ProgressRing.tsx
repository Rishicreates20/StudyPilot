"use client";
import { useEffect, useState } from "react";
import type { ProgressRingProps } from "../types";
import { clampPercent, cx } from "../utils";
import { masteryBand } from "./MasteryBadge";

/** Ring that sweeps in (500ms ease-out; instant under reduced motion via CSS). */
export function ProgressRing({ value, animateOnMount, size = 96, stroke, tone, sublabel, label, children, className }: ProgressRingProps) {
  const target = clampPercent(value);
  const [shown, setShown] = useState(animateOnMount === false ? target : 0);
  useEffect(() => {
    const t = setTimeout(() => setShown(target), 60);
    return () => clearTimeout(t);
  }, [target]);
  const sw = stroke || Math.max(6, Math.round(size / 10));
  const r = (size - sw) / 2;
  const C = 2 * Math.PI * r;
  const t = tone === "auto" ? masteryBand(target) : tone;
  return (
    <div
      className={cx("sp-ring", className)}
      style={{ width: size, height: size }}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(target)}
      aria-label={label || "Progress"}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={sw} className="sp-ring__track" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={sw}
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={C * (1 - shown / 100)}
          className={cx("sp-ring__fill", t && t !== "primary" && "sp-ring__fill--" + t)}
        />
      </svg>
      <span className="sp-ring__label" style={{ fontSize: Math.round(size * 0.26) }}>
        {children != null ? children : Math.round(target) + "%"}
        {sublabel ? <span className="sp-ring__sub">{sublabel}</span> : null}
      </span>
    </div>
  );
}
