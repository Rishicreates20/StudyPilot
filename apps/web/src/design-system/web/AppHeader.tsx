import type { AppHeaderProps } from "../types";
import { cx } from "../utils";
import { Logo } from "../core/Logo";

/** Website only (wide screens): compact logo + links header; current link is an inverted ink pill. */
export function AppHeader({ links = [], homeHref, actions, className }: AppHeaderProps) {
  return (
    <header className={cx("sp-header", className)}>
      <Logo size="sm" href={homeHref || "#"} />
      <nav className="sp-header__links" aria-label="Main">
        {links.map((l) => (
          <a key={l.label} href={l.href || "#"} className="sp-focus" aria-current={l.current ? "page" : undefined}>{l.label}</a>
        ))}
      </nav>
      {actions || null}
    </header>
  );
}
