"use client";

import { useRef, type KeyboardEvent } from "react";

const INDENT = "    ";

/**
 * A plain code box: monospace, no autocorrect, Tab indents (Shift+Tab outdents) and Enter keeps the indent.
 * Esc then Tab moves focus on, so keyboard users are never trapped inside it.
 */
export function CodeEditor({ value, onChange, label, disabled }: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  disabled?: boolean;
}) {
  const escaped = useRef(false);

  function replace(el: HTMLTextAreaElement, start: number, end: number, text: string, caret: number) {
    const next = el.value.slice(0, start) + text + el.value.slice(end);
    onChange(next);
    requestAnimationFrame(() => el.setSelectionRange(caret, caret));
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    const el = e.currentTarget;
    if (e.key === "Escape") {
      escaped.current = true;
      return;
    }
    if (e.key === "Tab" && !escaped.current && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const { selectionStart: s, selectionEnd: t, value: v } = el;
      const lineStart = v.lastIndexOf("\n", s - 1) + 1;
      if (e.shiftKey) {
        const lead = v.slice(lineStart).match(/^ {1,4}/)?.[0].length ?? 0;
        if (lead) replace(el, lineStart, lineStart + lead, "", Math.max(lineStart, s - lead));
      } else {
        replace(el, s, t, INDENT, s + INDENT.length);
      }
      return;
    }
    escaped.current = false;
    if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      const { selectionStart: s, selectionEnd: t, value: v } = el;
      const lineStart = v.lastIndexOf("\n", s - 1) + 1;
      const line = v.slice(lineStart, s);
      let indent = line.match(/^[ \t]*/)?.[0] ?? "";
      if (/[:{([]\s*$/.test(line)) indent += INDENT;
      e.preventDefault();
      replace(el, s, t, "\n" + indent, s + 1 + indent.length);
    }
  }

  return (
    <textarea
      className="practice-editor sp-focus"
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      spellCheck={false}
      autoCapitalize="off"
      autoComplete="off"
      autoCorrect="off"
      wrap="off"
      rows={18}
    />
  );
}
