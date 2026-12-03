"use client";
import { useState } from "react";
import type { WebNavProps } from "../types";
import { cx } from "../utils";
import { IconButton } from "../core/IconButton";
import { Logo } from "../core/Logo";
import { ThemeSwitcher } from "../core/ThemeSwitcher";

/** Website only. 72px top bar; links collapse into a drawer under 860px. */
export function WebNav({ links = [], actions, drawerActions, homeHref, themeSwitcher, theme, applyTheme, storageKey, className }: WebNavProps) {
  const [open, setOpen] = useState(false);
  return (
    <header className={cx("sp-wnav", className)}>
      <div className="sp-wnav__in">
        <Logo size="md" href={homeHref || "#"} />
        <nav className="sp-wnav__links" aria-label="Main">
          {links.map((l) => (
            <a key={l.label} href={l.href || "#"} className="sp-focus" aria-current={l.current ? "page" : undefined}>{l.label}</a>
          ))}
        </nav>
        <div className="sp-wnav__actions">
          {themeSwitcher !== false ? <ThemeSwitcher compact storageKey={storageKey} apply={applyTheme} defaultValue={theme} /> : null}
          {actions || null}
          <IconButton icon={open ? "x" : "menu"} label={open ? "Close menu" : "Open menu"} className="sp-wnav__menu" aria-expanded={open} onClick={() => setOpen(!open)} />
        </div>
      </div>
      {open ? (
        <nav className="sp-wnav__drawer" aria-label="Main">
          {links.map((l) => <a key={l.label} href={l.href || "#"} className="sp-focus">{l.label}</a>)}
          {drawerActions || null}
        </nav>
      ) : null}
    </header>
  );
}
