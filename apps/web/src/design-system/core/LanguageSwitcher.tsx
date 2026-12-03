"use client";
import { useEffect, useState } from "react";
import type { LanguageOption, LanguageSwitcherProps } from "../types";
import { cx } from "../utils";
import { Icon } from "./Icon";

export const LANGS: LanguageOption[] = [
  { code: "en", label: "English", short: "EN" },
  { code: "hi", label: "हिन्दी", short: "हि" },
  { code: "or", label: "ଓଡ଼ିଆ", short: "ଓ" },
];

/** English, हिन्दी, ଓଡ଼ିଆ, each in its own script; sets `lang` on <html>. */
export function LanguageSwitcher({ languages = LANGS, value, defaultValue, onChange, storageKey, apply, compact, fullWidth, label, className }: LanguageSwitcherProps) {
  const key = storageKey === undefined ? "studypilot-lang" : storageKey;
  const [own, setOwn] = useState(defaultValue || "en");
  const [ready, setReady] = useState(!!defaultValue || !key);
  useEffect(() => {
    if (!ready) {
      if (key) {
        try {
          const saved = window.localStorage.getItem(key);
          if (saved) setOwn(saved);
        } catch {}
      }
      setReady(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, []);
  const v = value !== undefined ? value : own;
  useEffect(() => {
    if (ready && apply !== false) document.documentElement.setAttribute("lang", v);
  }, [v, ready, apply]);
  function pick(c: string) {
    setOwn(c);
    if (key) {
      try {
        window.localStorage.setItem(key, c);
      } catch {}
    }
    onChange?.(c);
  }
  return (
    <div className={cx("sp-seg", "sp-lang", fullWidth && "sp-seg--full", className)} role="radiogroup" aria-label={label || "Language"}>
      <Icon name="languages" size={16} className="sp-lang__icon" />
      {languages.map((l) => (
        <button key={l.code} type="button" role="radio" lang={l.code} aria-checked={v === l.code} aria-pressed={v === l.code} onClick={() => pick(l.code)}>
          {compact ? l.short : l.label}
        </button>
      ))}
    </div>
  );
}
