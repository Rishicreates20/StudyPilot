"use client";
import type * as React from "react";
import { useState } from "react";
import type { FlashcardProps } from "../types";
import { cx } from "../utils";

/** Flips on tap / Space (450ms; faces swap instantly under reduced motion). */
export function Flashcard({ front, back, deck, flipped, defaultFlipped, onFlip, renderText, speakText, className }: FlashcardProps) {
  const [own, setOwn] = useState(!!defaultFlipped);
  const isFlipped = flipped !== undefined ? flipped : own;
  const flip = () => { setOwn(!isFlipped); onFlip?.(!isFlipped); };
  const text = (n: React.ReactNode) => {
    const s = typeof n === "string" || typeof n === "number" ? String(n) : "";
    return speakText ? speakText(s) : s;
  };
  const face = (n: React.ReactNode) => (typeof n === "string" && renderText ? renderText(n) : n);
  return (
    <button
      type="button"
      className={cx("sp-flash", className)}
      aria-pressed={isFlipped}
      aria-label={isFlipped ? `Answer: ${text(back)}. Flip back` : `Prompt: ${text(front)}. Flip to see the answer`}
      onClick={flip}
    >
      <span className="sp-flash__inner">
        <span className="sp-flash__face" aria-hidden>
          <span className="sp-flash__kicker">{deck || "Tap or press Space to flip"}</span>
          <span className="sp-flash__front">{face(front)}</span>
        </span>
        <span className="sp-flash__face sp-flash__face--back" aria-hidden>
          <span className="sp-flash__kicker">Answer</span>
          <span className="sp-flash__back">{face(back)}</span>
        </span>
      </span>
    </button>
  );
}
