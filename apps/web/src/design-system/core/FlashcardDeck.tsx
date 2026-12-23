"use client";
import type * as React from "react";
import { useEffect, useRef, useState } from "react";
import type { DeckEntry, FlashcardDeckProps } from "../types";
import type { Rating } from "../plan";
import { cx } from "../utils";
import { Button } from "./Button";
import { EmptyState } from "./EmptyState";
import { Flashcard } from "./Flashcard";
import { Illustration } from "./Illustration";
import { RatingDock } from "./RatingDock";

const RATE_KEYS: Record<string, Rating> = { "1": "again", "2": "hard", "3": "good", "4": "easy" };
const TALLY: [DeckEntry["rating"], string][] = [["again", "Again"], ["hard", "Hard"], ["good", "Good"], ["easy", "Easy"], ["skipped", "Skipped"]];
const SWIPE = 60;
const START = { i: 0, flipped: false, log: [] as DeckEntry[] };

/** One entry per card. Going back and rating again replaces the old rating; skipping past a rated card keeps it. */
function record(log: DeckEntry[], entry: DeckEntry): DeckEntry[] {
  const old = log.find((l) => l.id === entry.id);
  if (!old) return [...log, entry];
  return entry.rating === "skipped" ? log : log.map((l) => (l === old ? entry : l));
}

/**
 * A full review session that always moves forward: every rating saves and goes straight to the next card, and
 * Skip works without rating. The parent passes a fixed list of cards; nothing here waits for a save.
 */
export function FlashcardDeck({
  cards, deck, onRate, onFlip, renderText, speakText, onFinish, onExit, exitLabel = "Back to Today", emptyText, emptyAction, keyboard = true, showKeys = true, className,
}: FlashcardDeckProps) {
  const [s, set] = useState(START);
  const section = useRef<HTMLElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const card = cards[s.i];
  const done = !card;

  function go(to: number, entry?: DeckEntry) {
    const log = entry ? record(s.log, entry) : s.log;
    const i = Math.max(0, Math.min(cards.length, to));
    set({ i, flipped: false, log });
    if (i >= cards.length) onFinish?.(log);
  }
  function rate(rating: Rating) {
    if (!card) return;
    onRate?.(card, rating);
    go(s.i + 1, { id: card.id, rating });
  }
  const skip = () => card && go(s.i + 1, { id: card.id, rating: "skipped" });
  const back = () => s.i > 0 && go(s.i - 1);
  function flip() {
    set({ ...s, flipped: !s.flipped });
    onFlip?.(!s.flipped);
  }

  useEffect(() => {
    if (!keyboard || done) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : null;
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || t?.closest("input, textarea, select")) return;
      if (e.key === " " || e.key === "Enter") {
        if (t?.closest("button, a")) return; // the focused control handles it
        flip();
      } else if (s.flipped && RATE_KEYS[e.key]) rate(RATE_KEYS[e.key]);
      else if (e.key === "ArrowRight") skip();
      else if (e.key === "ArrowLeft") back();
      else return;
      e.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  // The button that was just pressed is gone after each step, so keep keyboard and screen-reader focus in the deck.
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) {
      moved.current = true;
      return;
    }
    if (document.activeElement && document.activeElement !== document.body) return;
    section.current?.querySelector<HTMLElement>(".sp-flash, .sp-btn")?.focus({ preventScroll: true });
  }, [s.i, s.flipped]);

  if (!cards.length) {
    return (
      <EmptyState
        illustration="cards"
        title="No cards due"
        description={emptyText ?? "Finish a lesson to unlock its flashcards. Come back tomorrow for your next review."}
        action={emptyAction}
      />
    );
  }

  if (done) {
    const rated = s.log.filter((l) => l.rating !== "skipped").length;
    return (
      <section ref={section} className={cx("sp-fdeck sp-fdeck--done", className)} aria-live="polite">
        <Illustration name="trophy" size={104} animated />
        <h2 className="sp-fdeck__donetitle">Deck done</h2>
        <p className="sp-fdeck__donetext">
          {rated} of {cards.length} {cards.length === 1 ? "card" : "cards"} reviewed{deck ? ` in ${deck}` : ""}.
        </p>
        <ul className="sp-fdeck__tally">
          {TALLY.map(([r, label]) => {
            const n = s.log.filter((l) => l.rating === r).length;
            return n ? <li key={r} className={"sp-fdeck__tally--" + r}><strong>{n}</strong> {label}</li> : null;
          })}
        </ul>
        <div className="sp-fdeck__doneactions">
          {onExit ? <Button size="lg" fullWidth onClick={onExit}>{exitLabel}</Button> : null}
          <Button size="lg" variant="secondary" fullWidth icon="rotate-ccw" onClick={() => set(START)}>Review again</Button>
        </div>
      </section>
    );
  }

  const lines = [card.front, card.back].some((x) => typeof x === "string" && x.includes("\n"));
  return (
    <section ref={section} className={cx("sp-fdeck", className)} aria-label={`${deck || "Flashcards"} review`}>
      <div className="sp-fdeck__head">
        <span className="sp-fdeck__name">{deck || "Flashcards"}</span>
        <span className="sp-fdeck__count" aria-live="polite">Card {s.i + 1} of {cards.length}</span>
      </div>
      <div className="sp-bar__track sp-bar__track--thin" role="progressbar" aria-valuemin={0} aria-valuemax={cards.length} aria-valuenow={s.i} aria-label="Cards reviewed">
        <span className="sp-bar__fill" style={{ width: `${(s.i / cards.length) * 100}%` }} />
      </div>
      <div
        className="sp-fdeck__stage"
        lang={card.lang}
        onPointerDown={(e) => {
          start.current = { x: e.clientX, y: e.clientY };
          swiped.current = false;
        }}
        onPointerCancel={() => (start.current = null)}
        onPointerUp={(e) => {
          if (!start.current) return;
          const dx = e.clientX - start.current.x;
          const dy = e.clientY - start.current.y;
          start.current = null;
          if (Math.abs(dx) < SWIPE || Math.abs(dx) < Math.abs(dy)) return;
          swiped.current = true;
          if (dx < 0) skip();
          else back();
        }}
        // A swipe ends with a click on the card; that click must not also flip it.
        onClickCapture={(e: React.MouseEvent) => {
          if (!swiped.current || e.detail === 0) return; // detail 0 is a keyboard press
          swiped.current = false;
          e.stopPropagation();
        }}
      >
        <Flashcard key={card.id} className={lines ? "sp-flash--lines" : undefined} front={card.front} back={card.back} deck={card.label} flipped={s.flipped} onFlip={flip} renderText={renderText} speakText={speakText} />
      </div>
      <div className="sp-fdeck__actions">
        {s.flipped ? (
          <>
            <p className="sp-fdeck__hint">How well did you remember it?</p>
            <RatingDock interval={card.interval} labels={card.intervals} onRate={rate} />
          </>
        ) : (
          <>
            <Button size="lg" fullWidth onClick={flip}>Show answer</Button>
            <div className="sp-fdeck__nav">
              <Button variant="ghost" icon="chevron-left" disabled={s.i === 0} onClick={back}>Previous</Button>
              <Button variant="ghost" iconEnd="chevron-right" onClick={skip}>{s.i === cards.length - 1 ? "Skip and finish" : "Skip"}</Button>
            </div>
          </>
        )}
      </div>
      {showKeys && keyboard ? (
        <p className="sp-fdeck__keys"><kbd>Space</kbd> flip · <kbd>1</kbd>–<kbd>4</kbd> rate · <kbd>→</kbd> skip · <kbd>←</kbd> back</p>
      ) : null}
    </section>
  );
}
