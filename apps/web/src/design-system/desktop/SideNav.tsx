import type * as React from "react";
import type { SideNavItem, SideNavProps } from "../types";
import { cx } from "../utils";
import { Avatar } from "../core/Avatar";
import { Icon } from "../core/Icon";
import { Logo } from "../core/Logo";

export const SIDE_NAV_ITEMS: SideNavItem[] = [
  { id: "today", label: "Today", icon: "house" },
  { id: "roadmap", label: "Roadmap", icon: "map" },
  { id: "review", label: "Review", icon: "layers" },
  { id: "library", label: "Library", icon: "library" },
  { id: "notifications", label: "Notifications", icon: "bell" },
];

/** Desktop app only. The left sidebar: logo, destinations with sun counts, an optional context section, the learner. */
export function SideNav({ items = SIDE_NAV_ITEMS, active, onNavigate, outline, outlineTitle, footer, user, homeHref, className }: SideNavProps) {
  return (
    <div className={cx("sp-sidenav", className)}>
      <div className="sp-sidenav__top"><Logo size="sm" href={homeHref || "#"} /></div>
      <nav className="sp-sidenav__nav" aria-label="Main">
        {items.map((it) => (
          <a
            key={it.id}
            href={it.href || "#"}
            className="sp-sidenav__item sp-focus"
            aria-current={it.id === active ? "page" : undefined}
            onClick={onNavigate ? (e: React.MouseEvent) => onNavigate(it.id, e) : undefined}
          >
            <Icon name={it.icon} size={18} />
            <span>{it.label}</span>
            {it.count ? <span className="sp-sidenav__count" aria-label={`${it.count} waiting`}>{it.count}</span> : null}
          </a>
        ))}
      </nav>
      {outline ? (
        <div className="sp-sidenav__section">
          {outlineTitle ? <p className="sp-sidenav__label">{outlineTitle}</p> : null}
          {outline}
        </div>
      ) : null}
      <div className="sp-sidenav__foot">
        {footer || null}
        {user?.name ? (
          <a href={user.href || "#"} className="sp-sidenav__user sp-focus" onClick={user.onClick}>
            <Avatar name={user.name} illustration={user.avatar} size={36} />
            <span style={{ minWidth: 0 }}>
              <strong>{user.name}</strong>
              {user.meta ? <small>{user.meta}</small> : null}
            </span>
            <Icon name="settings" size={16} />
          </a>
        ) : null}
      </div>
    </div>
  );
}
