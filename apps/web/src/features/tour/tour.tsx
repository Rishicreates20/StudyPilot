"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Button, Illustration } from "@/components/ds";
import { qk, useMe, useOverview } from "@/lib/api/queries";
import type { Profile } from "@/lib/api/types";
import { mutations } from "@/lib/mutations";
import { PERCH, arcControl, flightFrames, isNewLearner, placeCard, spotlight, type Box, type Point } from "./logic";
import { clearReplay, rememberSeen, replayAsked, seenHere } from "./seen";
import { TOURS, type TourName, type TourStep } from "./steps";

/** Lets the screen's own entrance finish before anything is pointed at. */
const START_DELAY = 700;
const FLIGHT_MS = 750;
const PLANE = 64;

function motionOff(): boolean {
  return (
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    document.documentElement.getAttribute("data-low-data") === "on"
  );
}

function findTarget(step: TourStep): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(step.target)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && !el.closest("[inert]")) return el;
  }
  return null;
}

/** True for controls that stay put while the page scrolls (bottom bar, sidebar, toolbars). */
function isPinned(el: HTMLElement): boolean {
  for (let n: HTMLElement | null = el; n && n !== document.body; n = n.parentElement) {
    const p = getComputedStyle(n).position;
    if (p === "sticky" || p === "fixed") return true;
  }
  return false;
}

/**
 * Shows a new learner around the screen they're on: a paper plane flies to each control in turn and a card says when
 * to use it. Runs once per learner, when `ready` (the screen has its content).
 */
export function Tour({ name, ready }: { name: TourName; ready: boolean }) {
  const qc = useQueryClient();
  const me = useMe();
  const overview = useOverview();
  const [steps, setSteps] = useState<TourStep[] | null>(null);

  const profile = me.data;
  const userId = profile?.id;
  const known = !!profile && !overview.isPending;
  const isNew = known && isNewLearner(profile.created_at, overview.data?.lessons_completed);
  const seen = !!profile?.preferences?.tours_seen?.includes(name);

  useEffect(() => {
    if (!ready || !known || !userId) return;
    if (!replayAsked(name) && (!isNew || seen || seenHere(userId, name))) return;
    const t = window.setTimeout(() => {
      const found = TOURS[name].filter(findTarget);
      if (found.length) setSteps((s) => s ?? found);
    }, START_DELAY);
    return () => window.clearTimeout(t);
  }, [ready, known, userId, isNew, seen, name]);

  const close = useCallback(() => {
    setSteps(null);
    clearReplay(name);
    if (!userId) return;
    rememberSeen(userId, name);
    const prefs = qc.getQueryData<Profile>(qk.me)?.preferences ?? {};
    if (prefs.tours_seen?.includes(name)) return;
    // If this doesn't save, the tour could show once more on another device. Not worth an error message.
    mutations
      .updateMe({ preferences: { ...prefs, tours_seen: [...(prefs.tours_seen ?? []), name] } })
      .then((p) => qc.setQueryData(qk.me, p))
      .catch(() => {});
  }, [name, userId, qc]);

  return steps ? createPortal(<TourOverlay steps={steps} onClose={close} />, document.body) : null;
}

interface Placed {
  step: number;
  hole: Box;
  card: Point;
}

function TourOverlay({ steps, onClose }: { steps: TourStep[]; onClose: () => void }) {
  const [i, setI] = useState(0);
  const [placed, setPlaced] = useState<Placed | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const planeRef = useRef<HTMLDivElement>(null);
  const trailRef = useRef<SVGPathElement>(null);
  const perch = useRef<Point | null>(null);
  const flownTo = useRef(-1);

  const step = steps[i];
  const last = i === steps.length - 1;
  const arrived = placed?.step === i;

  // Put the page, and the keyboard, back where they were when the tour ends.
  useEffect(() => {
    const focused = document.activeElement as HTMLElement | null;
    const scroller = document.querySelector<HTMLElement>(".sp-desk__main") ?? document.scrollingElement;
    const top = scroller?.scrollTop ?? 0;
    return () => {
      scroller?.scrollTo({ top, behavior: motionOff() ? "auto" : "smooth" });
      focused?.focus?.({ preventScroll: true });
    };
  }, []);

  // Bring the control into view, wait for it to stop moving, then follow it (rotation, resize, late content).
  useEffect(() => {
    const first = findTarget(step);
    if (first && !isPinned(first)) {
      // A tall panel goes to the top, which leaves room for the card under it on a small phone.
      const tall = first.offsetHeight > window.innerHeight * 0.35;
      first.scrollIntoView({ block: tall ? "start" : "center", behavior: motionOff() ? "auto" : "smooth" });
    }
    let raf = 0;
    let before = "";
    let still = 0;
    let shown = "";
    const started = performance.now();
    const tick = (now: number) => {
      const el = findTarget(step);
      const card = cardRef.current;
      if (el && card) {
        const view = { width: window.innerWidth, height: window.innerHeight };
        const hole = spotlight(el.getBoundingClientRect(), view);
        const size = { width: card.offsetWidth, height: card.offsetHeight };
        const key = [hole.left, hole.top, hole.width, hole.height, size.height, view.width, view.height].map(Math.round).join();
        still = key === before ? still + 1 : 0;
        before = key;
        if (key !== shown && (still >= 6 || shown || now - started > 1500)) {
          shown = key;
          setPlaced({ step: i, hole, card: placeCard(hole, size, view) });
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [step, i]);

  // Fly the plane to the card's corner.
  useLayoutEffect(() => {
    const plane = planeRef.current;
    const card = cardRef.current;
    if (!placed || !plane || !card) return;
    const to = { x: placed.card.x + card.offsetWidth - PLANE - 12, y: placed.card.y - PERCH };
    const from = perch.current ?? { x: -PLANE, y: window.innerHeight * 0.7 };
    perch.current = to;
    plane.style.transform = `translate(${to.x}px, ${to.y}px)`;
    if (flownTo.current === placed.step) return;
    flownTo.current = placed.step;
    if (motionOff()) return;
    const timing = { duration: FLIGHT_MS, easing: "cubic-bezier(.45, 0, .2, 1)" };
    plane.animate(
      flightFrames(from, to).map((f) => ({ transform: `translate(${f.x}px, ${f.y}px) rotate(${f.tilt}deg)` })),
      timing,
    );
    const mid = PLANE / 2;
    const c = arcControl(from, to);
    trailRef.current?.setAttribute("d", `M${from.x + mid} ${from.y + mid} Q${c.x + mid} ${c.y + mid} ${to.x + mid} ${to.y + mid}`);
    trailRef.current?.animate([{ opacity: 0 }, { opacity: 0.9, offset: 0.4 }, { opacity: 0 }], { duration: FLIGHT_MS * 1.6 });
  }, [placed]);

  // Each stop is read out as the card takes focus.
  useEffect(() => {
    if (arrived) cardRef.current?.focus({ preventScroll: true });
  }, [arrived, i]);

  const next = useCallback(() => (last ? onClose() : setI(i + 1)), [last, onClose, i]);
  const back = useCallback(() => setI(Math.max(0, i - 1)), [i]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") back();
      else if (e.key === "Tab") {
        const card = cardRef.current;
        const stops = card ? [...card.querySelectorAll<HTMLElement>("button")] : [];
        if (!stops.length) return;
        const at = stops.indexOf(document.activeElement as HTMLElement);
        const to = e.shiftKey ? (at <= 0 ? stops.length - 1 : at - 1) : (at + 1) % stops.length;
        stops[to].focus();
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onClose, next, back]);

  // The page behind stays still, so the highlighted control does too.
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = rootRef.current;
    const stop = (e: Event) => e.preventDefault();
    root?.addEventListener("wheel", stop, { passive: false });
    root?.addEventListener("touchmove", stop, { passive: false });
    return () => {
      root?.removeEventListener("wheel", stop);
      root?.removeEventListener("touchmove", stop);
    };
  }, []);

  return (
    <div ref={rootRef} className="app-tour" data-arrived={arrived || undefined}>
      <div
        className="app-tour__hole"
        style={placed ? placed.hole : { left: "50%", top: "50%", width: 0, height: 0 }}
        aria-hidden
      />
      <svg className="app-tour__trail" aria-hidden>
        <path ref={trailRef} />
      </svg>
      <div
        ref={cardRef}
        className="sp-float app-tour__card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        tabIndex={-1}
        style={placed ? { left: placed.card.x, top: placed.card.y } : undefined}
      >
        <p className="metric app-muted app-p">{`${i + 1} / ${steps.length}`}</p>
        <h2 id="tour-title" className="sp-display app-tour__title">{step.title}</h2>
        <p id="tour-body" className="app-tour__body">{step.body}</p>
        <div className="app-tour__actions">
          {last ? null : <Button size="sm" variant="ghost" onClick={onClose}>Skip</Button>}
          <span style={{ flex: 1 }} />
          {i > 0 ? <Button size="sm" variant="secondary" onClick={back}>Back</Button> : null}
          <Button size="sm" iconEnd={last ? "check" : "chevron-right"} onClick={next}>{last ? "Got it" : "Next"}</Button>
        </div>
      </div>
      <div ref={planeRef} className="app-tour__plane" style={{ visibility: placed ? undefined : "hidden" }} aria-hidden>
        <Illustration name="plane" size={PLANE} animated />
      </div>
    </div>
  );
}
