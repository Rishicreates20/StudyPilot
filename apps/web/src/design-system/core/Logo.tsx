import type { LogoProps } from "../types";
import { cx } from "../utils";

const LOGO_SIZES = { sm: [24, 20], md: [32, 26], lg: [48, 40] } as const;

/** The paper-plane tile. Tile follows `primary`, plane `on-primary`. */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden className="sp-icon">
      <rect width={32} height={32} rx={9} className="sp-logo__tile" />
      <path d="M7.5 15.2 24.5 7.5 17 24.5l-2.6-6.9-6.9-2.4Z" className="sp-logo__plane" />
      <path d="m14.4 17.6 5.2-5.2" strokeWidth={1.6} strokeLinecap="round" className="sp-logo__crease" />
    </svg>
  );
}

/** Mark + live "StudyPilot" wordmark in the display face. */
export function Logo({ size = "md", wordmark, href, className }: LogoProps) {
  const [mark, word] = LOGO_SIZES[size];
  const inner = (
    <>
      <LogoMark size={mark} />
      {wordmark !== false ? <span className="sp-logo__word" style={{ fontSize: word }}>StudyPilot</span> : null}
    </>
  );
  const a11y = wordmark === false ? { role: "img", "aria-label": "StudyPilot" } : {};
  if (href) return <a {...a11y} className={cx("sp-logo", className)} href={href}>{inner}</a>;
  return <span {...a11y} className={cx("sp-logo", className)}>{inner}</span>;
}
Logo.Mark = LogoMark;
