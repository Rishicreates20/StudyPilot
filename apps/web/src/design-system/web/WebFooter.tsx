import type { WebFooterProps } from "../types";
import { cx } from "../utils";
import { Logo } from "../core/Logo";
import { Footer } from "../app/Footer";

/** Website only. Brand + link columns, then the animated credit (the same credit block as the app's Footer, as in the package). */
export function WebFooter({ tagline, brandExtra, columns = [], author, authorHref, note, className }: WebFooterProps) {
  return (
    <div className={cx("sp-wfoot", className)}>
      <div className="sp-wfoot__in">
        <div className="sp-wfoot__brand">
          <Logo size="md" />
          <p>{tagline || "Turn a goal into a day-by-day plan you'll actually finish."}</p>
          {brandExtra || null}
        </div>
        {columns.map((c) => (
          <nav key={c.title} className="sp-wfoot__col" aria-label={c.title}>
            <h3>{c.title}</h3>
            {c.links.map((l) => <a key={l.label} href={l.href || "#"} className="sp-focus">{l.label}</a>)}
          </nav>
        ))}
      </div>
      <Footer author={author} authorHref={authorHref} note={note} className="sp-wfoot__love" />
    </div>
  );
}
