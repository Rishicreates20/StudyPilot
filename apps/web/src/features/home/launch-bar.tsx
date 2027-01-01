"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Illustration } from "@/components/ds";
import { isPrelaunch } from "@/lib/env";
import { countdown, launchPhase, routeProgress } from "./launch";

/** One digit. When it changes, the old one rolls out as the new one rolls in. */
function Digit({ value }: { value: string }) {
  const [shown, setShown] = useState<{ now: string; was: string | null }>({ now: value, was: null });
  if (value !== shown.now) setShown({ now: value, was: shown.now });
  return (
    <span className="sp-launch__digit">
      {shown.was === null ? null : <span key={`out-${shown.now}`} className="sp-launch__out">{shown.was}</span>}
      <span key={`in-${shown.now}`} className={shown.was === null ? undefined : "sp-launch__in"}>{shown.now}</span>
    </span>
  );
}

function Unit({ value, label }: { value: number | null; label: string }) {
  const text = value === null ? "––" : String(value).padStart(2, "0");
  return (
    <span className="sp-launch__unit">
      <span className="sp-launch__digits">{[...text].map((d, i) => <Digit key={i} value={d} />)}</span>
      <span className="sp-launch__label">{label}</span>
    </span>
  );
}

/** Homepage only: the New Year greeting and the countdown to the worldwide launch. Removes itself afterwards. */
export function LaunchBar() {
  // The page is built ahead of time, so the clock starts in the browser; the bar keeps its height until then.
  const [now, setNow] = useState<number | null>(null);
  const phase = now === null ? "counting" : launchPhase(now, isPrelaunch);

  useEffect(() => {
    if (phase === "hidden") {
      // The page just got shorter: the pinned "How it works" section has to measure itself again.
      ScrollTrigger.refresh();
      return;
    }
    let timer: number;
    const tick = () => {
      setNow(Date.now());
      // Aim just past the next whole second, so the clock never skips or repeats one.
      timer = window.setTimeout(tick, 1010 - (Date.now() % 1000));
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [phase]);

  if (phase === "hidden") return null;
  const left = now === null ? null : countdown(now);

  return (
    <section className="sp-launch" aria-label="Worldwide launch">
      <div className="sp-launch__row">
        <p className="sp-launch__msg">
          <strong>Happy New Year!</strong>{" "}
          <span>{phase === "open" ? "StudyPilot is now open worldwide." : "StudyPilot opens worldwide on 25 January."}</span>
        </p>
        {phase === "counting" ? (
          <>
            <div
              className="sp-launch__route"
              style={{ "--at": now === null ? 0 : routeProgress(now) } as CSSProperties}
              aria-hidden
            >
              <span className="sp-launch__plane"><Illustration name="plane" size={36} /></span>
            </div>
            <div className="sp-launch__clock" role="timer" aria-label={left ? `${left.days} days, ${left.hours} hours and ${left.minutes} minutes to go` : "Countdown"}>
              <span className="sp-launch__units" aria-hidden>
                <Unit value={left?.days ?? null} label="days" />
                <Unit value={left?.hours ?? null} label="hours" />
                <Unit value={left?.minutes ?? null} label="min" />
                <Unit value={left?.seconds ?? null} label="sec" />
              </span>
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
