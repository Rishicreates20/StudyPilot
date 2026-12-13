"use client";

import { useEffect, useState, type CSSProperties } from "react";

const STEP_MS = 42;
const START_MS = 220;

function motionOff(): boolean {
  if (typeof window === "undefined") return true;
  return (
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    document.documentElement.getAttribute("data-low-data") === "on"
  );
}

/**
 * A screen title that types itself out once, the way a goal is typed into StudyPilot.
 *
 * The full text is always in the accessible name and sits invisibly underneath, so the heading never changes
 * height while it types and screen readers hear it once. Changing `text` (next welcome card, Sign in ↔ Create
 * account) types the new title. With reduced motion or low-data mode the title is simply there.
 */
export function TypeHeadline({ text, className, style }: { text: string; className?: string; style?: CSSProperties }) {
  const [shown, setShown] = useState(0);
  const [typing, setTyping] = useState(false);
  // Until the script runs, the plain title shows (server render, no JavaScript).
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(true);
    if (motionOff()) {
      setShown(text.length);
      setTyping(false);
      return;
    }
    setShown(0);
    setTyping(true);
    let n = 0;
    let timer = window.setTimeout(function tick() {
      n += 1;
      setShown(n);
      if (n < text.length) {
        // A short pause after a space reads like a person typing, not a ticker.
        timer = window.setTimeout(tick, text[n - 1] === " " ? STEP_MS * 2 : STEP_MS);
      } else {
        timer = window.setTimeout(() => setTyping(false), 900);
      }
    }, START_MS);
    return () => window.clearTimeout(timer);
  }, [text]);

  return (
    <h1 className={"app-type " + (className ?? "")} style={style} aria-label={text} data-ready={ready ? "true" : undefined}>
      <span className="app-type__ghost" aria-hidden>{text}</span>
      <span className="app-type__live" aria-hidden>
        {text.slice(0, shown)}
        <span className="app-type__caret" data-on={typing ? "true" : undefined} />
      </span>
    </h1>
  );
}
