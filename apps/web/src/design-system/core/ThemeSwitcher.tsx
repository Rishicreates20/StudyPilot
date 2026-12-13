"use client";
import { useEffect, useState } from "react";
import type { IconName, ThemeMode, ThemeSwitcherProps } from "../types";
import { cx } from "../utils";
import { Icon } from "./Icon";

import { THEME_KEY } from "../theme-boot";
export { THEME_KEY };

function systemTheme(): "light" | "dark" {
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  } catch {
    return "light";
  }
}

/** Sets data-theme and color-scheme on <html>. "system" follows the device. */
export function applyTheme(mode: ThemeMode): "light" | "dark" {
  const t = mode === "system" ? systemTheme() : mode;
  const el = document.documentElement;
  el.setAttribute("data-theme", t);
  // "only light" asks phone browsers with a forced dark mode not to repaint the light theme.
  el.style.colorScheme = t === "dark" ? "dark" : "only light";
  return t;
}

export function readTheme(key?: string): ThemeMode {
  try {
    return (window.localStorage.getItem(key || THEME_KEY) as ThemeMode) || "system";
  } catch {
    return "system";
  }
}

const OPTIONS: [ThemeMode, IconName, string][] = [["light", "sun", "Light"], ["dark", "moon", "Dark"], ["system", "monitor", "System"]];

/** Light / Dark / System. Saves to localStorage "studypilot-theme" and applies at once (no colour transitions). */
export function ThemeSwitcher({ value, defaultValue, onChange, storageKey, apply, compact, fullWidth, label, className }: ThemeSwitcherProps) {
  const key = storageKey === undefined ? THEME_KEY : storageKey;
  // The saved mode is read after mount so the server render and the first client render agree.
  const [own, setOwn] = useState<ThemeMode>(defaultValue || "system");
  const [ready, setReady] = useState(!!defaultValue || !key);
  useEffect(() => {
    if (!ready) {
      if (key) setOwn(readTheme(key));
      setReady(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, []);
  const mode = value !== undefined ? value : own;
  useEffect(() => {
    if (!ready || apply === false) return;
    applyTheme(mode);
    if (mode !== "system") return;
    let mq: MediaQueryList;
    try {
      mq = window.matchMedia("(prefers-color-scheme: dark)");
    } catch {
      return;
    }
    const f = () => applyTheme("system");
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, [mode, ready, apply]);
  function pick(m: ThemeMode) {
    setOwn(m);
    if (key) {
      try {
        window.localStorage.setItem(key, m);
      } catch {}
    }
    onChange?.(m);
  }
  return (
    <div
      className={cx("sp-seg", "sp-theme", fullWidth && "sp-seg--full", compact && "sp-theme--compact", className)}
      role="radiogroup"
      aria-label={label || "Appearance"}
    >
      {OPTIONS.map(([m, icon, text]) => (
        <button key={m} type="button" role="radio" aria-checked={mode === m} aria-pressed={mode === m} aria-label={compact ? text : undefined} title={text} onClick={() => pick(m)}>
          <Icon name={icon} size={16} />
          {compact ? null : text}
        </button>
      ))}
    </div>
  );
}
ThemeSwitcher.apply = applyTheme;
ThemeSwitcher.read = readTheme;
