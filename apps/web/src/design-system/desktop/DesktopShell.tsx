"use client";
import { useState } from "react";
import type { DesktopShellProps } from "../types";
import { cx } from "../utils";

/** Desktop app only (signed in, ≥1024px). Sidebar, a main column that scrolls on its own, and an optional rail. */
export function DesktopShell({ sidebar, rail, railLabel, focus: focusProp, defaultFocus, onFocusChange, height, children, className }: DesktopShellProps) {
  const [own, setOwn] = useState(!!defaultFocus);
  const focus = focusProp !== undefined ? focusProp : own;
  const ctx = { focus, setFocus: (v: boolean) => { setOwn(v); onFocusChange?.(v); } };
  const kids = typeof children === "function" ? children(ctx) : children;
  return (
    <div className={cx("sp-desk", focus && "sp-desk--focus", !rail && "sp-desk--norail", className)} style={{ height }}>
      <aside className="sp-desk__side" aria-label="Sidebar" aria-hidden={focus || undefined} inert={focus || undefined}>{sidebar}</aside>
      <main className="sp-desk__main" id="main-content">{kids}</main>
      {rail ? (
        <aside className="sp-desk__rail" aria-label={railLabel || "Notes and suggestions"} aria-hidden={focus || undefined} inert={focus || undefined}>
          {typeof rail === "function" ? rail(ctx) : rail}
        </aside>
      ) : null}
    </div>
  );
}
