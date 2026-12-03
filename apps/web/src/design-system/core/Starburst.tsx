import type { StarburstProps } from "../types";
import { cx } from "../utils";
import { Icon } from "./Icon";

function burstPath(n: number, outer: number, inner: number): string {
  let d = "";
  const c = 50;
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? inner : outer;
    const a = (Math.PI * i) / n - Math.PI / 2;
    d += (i ? "L" : "M") + (c + r * Math.cos(a)).toFixed(2) + " " + (c + r * Math.sin(a)).toFixed(2);
  }
  return d + "Z";
}

/** The 12-point badge path, shared with Confetti. */
export const BURST = burstPath(12, 46, 38);

/** 12-point badge holding one icon or a 1–3 character number. */
export function Starburst({ tone = "lilac", size = 64, icon, label, children, className }: StarburstProps) {
  return (
    <span className={cx("sp-burst", "sp-burst--" + tone, className)} style={{ width: size, height: size }}>
      <svg className="sp-burst__shape" viewBox="0 0 100 100" aria-hidden>
        <path d={BURST} />
      </svg>
      <span className="sp-burst__inner" style={{ fontSize: Math.round(size * 0.3) }}>
        {icon ? <Icon name={icon} size={Math.round(size * 0.4)} label={label} /> : children}
      </span>
    </span>
  );
}
