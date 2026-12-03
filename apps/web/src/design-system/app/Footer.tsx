import type { FooterProps } from "../types";
import { cx } from "../utils";
import { Illustration } from "../core/Illustration";

/** "Created with ♥ by rishicreates26": the beating heart and the paper plane on its dashed trail. Keep the credit intact. */
export function Footer({ author = "rishicreates26", authorHref, links, note, year, className }: FooterProps) {
  return (
    <footer className={cx("sp-footer", className)}>
      <span className="sp-footer__trail" aria-hidden />
      <span className="sp-footer__plane" aria-hidden><Illustration name="plane" size={44} className="sp-footer__art" /></span>
      <div className="sp-footer__love">
        <span>Created with</span>
        <Illustration name="heart" size={30} animated label="love" />
        <span>by</span>
        <a href={authorHref || "#"} className="sp-footer__author sp-focus">{author}</a>
      </div>
      {links && links.length ? (
        <nav className="sp-footer__links" aria-label="Footer">
          {links.map((l) => <a key={l.label} href={l.href || "#"} className="sp-focus">{l.label}</a>)}
        </nav>
      ) : null}
      <p className="sp-footer__small" suppressHydrationWarning>{note || "© " + (year || new Date().getFullYear()) + " StudyPilot"}</p>
    </footer>
  );
}
