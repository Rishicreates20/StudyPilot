import type { ConfettiProps } from "../types";
import { cx, type CSSVars } from "../utils";
import { BURST } from "./Starburst";

const CONF_COLORS = ["art-sun", "art-lilac", "art-coral", "art-cobalt", "art-mint", "art-sky"];
const SHAPES = ["disc", "pill", "burst", "square"] as const;

/** Falls once on milestones; hidden under reduced motion (CSS). Deterministic, so server and client agree. */
export function Confetti({ count = 28, active, loop, spread = 1.6, className }: ConfettiProps) {
  if (active === false) return null;
  const pieces = Array.from({ length: count }, (_, i) => {
    const r1 = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1);
    const r2 = Math.abs((Math.sin(i * 78.233) * 12543.123) % 1);
    const r3 = Math.abs((Math.sin(i * 39.425) * 9631.77) % 1);
    const shape = SHAPES[i % 4];
    const col = "var(--" + CONF_COLORS[i % CONF_COLORS.length] + ")";
    const style: CSSVars = {
      left: (r1 * 100).toFixed(1) + "%",
      "--dx": ((r2 - 0.5) * 120).toFixed(0) + "px",
      "--rot": (r3 * 720 - 360).toFixed(0) + "deg",
      animationDelay: (r2 * spread).toFixed(2) + "s",
      animationDuration: (2.6 + r3 * 1.8).toFixed(2) + "s",
    };
    return (
      <span key={i} className="sp-confetti__p" style={style}>
        {shape === "burst" ? (
          <svg viewBox="0 0 100 100" width={18} height={18}>
            <path d={BURST} fill={col} stroke="var(--art-line)" strokeWidth={6} strokeLinejoin="round" />
          </svg>
        ) : (
          <span className={"sp-confetti__shape sp-confetti__shape--" + shape} style={{ background: col }} />
        )}
      </span>
    );
  });
  return <div className={cx("sp-confetti", loop && "sp-confetti--loop", className)} aria-hidden>{pieces}</div>;
}
