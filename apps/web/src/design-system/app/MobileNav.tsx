"use client";
import type * as React from "react";
import { useState } from "react";
import type { MobileNavItem, MobileNavProps } from "../types";
import { cx } from "../utils";
import { Icon } from "../core/Icon";

export const NAV_ITEMS: MobileNavItem[] = [
  { id: "today", label: "Today", icon: "house" },
  { id: "roadmap", label: "Roadmap", icon: "map" },
  { id: "review", label: "Review", icon: "layers" },
  { id: "vault", label: "Vault", icon: "library" },
];

/** App only. The four destinations; the current tab is a cobalt pill. */
export function MobileNav({ items = NAV_ITEMS, active, defaultActive, onChange, className }: MobileNavProps) {
  const [own, setOwn] = useState(defaultActive || items[0]?.id);
  const current = active !== undefined ? active : own;
  return (
    <nav className={cx("sp-nav", className)} aria-label="Main">
      {items.map((it) => {
        const isCurrent = it.id === current;
        const onClick = (e: React.MouseEvent) => { setOwn(it.id); onChange?.(it.id, e); };
        const inner = (
          <>
            <span className="sp-nav__pill"><Icon name={it.icon} size={20} /></span>
            {it.label}
          </>
        );
        return it.href ? (
          <a key={it.id} href={it.href} className="sp-nav__item" aria-current={isCurrent ? "page" : undefined} onClick={onClick}>{inner}</a>
        ) : (
          <button key={it.id} type="button" className="sp-nav__item" aria-current={isCurrent ? "page" : undefined} onClick={onClick}>{inner}</button>
        );
      })}
    </nav>
  );
}
