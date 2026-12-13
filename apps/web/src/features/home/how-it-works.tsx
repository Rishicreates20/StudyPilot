"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import {
  Button, Card, Flashcard, Illustration, MasteryBadge, MinutesPicker, OptionCard, RatingDock, Roadmap, planDays,
} from "@/components/ds";
import { SMOOTH_EVENT, navOffset } from "./smooth-scroll";

gsap.registerPlugin(ScrollTrigger, MotionPathPlugin);

/** The pinned walk-through needs room and motion; phones and "reduce motion" get the same four steps as rows. */
const PIN_QUERY = "(min-width: 1024px) and (min-height: 640px) and (prefers-reduced-motion: no-preference)";

/** The flight path: four stops on a gentle S, the same dashed cobalt trail the footer plane leaves. */
const PATH = "M24 24 C44 74 4 114 24 164 C44 214 4 254 24 304 C44 354 4 394 24 444";
const STOPS = [24, 164, 304, 444];

interface StepState { reveal: boolean; flipped: boolean | undefined; onFlip: (v: boolean) => void; minutes: number; setMinutes: (m: number) => void }

interface Step { n: string; title: string; text: ReactNode; ui: (s: StepState) => ReactNode }

const STEPS: Step[] = [
  {
    n: "01",
    title: "You set the pace",
    text: (
      <>
        <p>
          Pick your daily minutes and the plan length follows:{" "}
          <strong>30 minutes a day gives a {planDays(30)}-day plan</strong>, 60 minutes gives {planDays(60)} days.
        </p>
        <p>Try it: the number is the same calculation the app uses.</p>
      </>
    ),
    ui: ({ minutes, setMinutes }) => <Card surface="outlined"><MinutesPicker value={minutes} onChange={setMinutes} /></Card>,
  },
  {
    n: "02",
    title: "One lesson at a time",
    text: (
      <>
        <p>
          Your goal becomes ordered modules of topics. Each topic is one lesson (objectives, a worked example,
          common mistakes) at Simpler, Standard or Deep dive depth.
        </p>
        <p>Finished topics turn green and keep their quiz score.</p>
      </>
    ),
    ui: () => (
      <Card surface="outlined" aria-label="Example roadmap">
        <Roadmap
          modules={[{
            title: "Engineering drawing",
            topics: [
              { title: "Lines and lettering", status: "completed", minutes: 30, score: 100 },
              { title: "Drawing instruments and setup", status: "active", minutes: 30, action: <Button size="sm" variant="sun" iconEnd="chevron-right" tabIndex={-1}>Resume</Button> },
              { title: "Scales", minutes: 30 },
            ],
          }]}
        />
      </Card>
    ),
  },
  {
    n: "03",
    title: "A short quiz, then you know",
    text: (
      <p>
        After each lesson, a five-question quiz. Your score becomes the topic&apos;s mastery:{" "}
        <strong>85% and up is Mastered</strong>. Wrong answers show the right one straight away, and go to
        your review list.
      </p>
    ),
    ui: ({ reveal }) => (
      <div className="sp-hrow__quiz" aria-label={reveal ? "Example quiz question with its answer revealed" : "Example quiz question with an answer picked"}>
        <p className="type-title m-0">Which pencil is best for construction lines?</p>
        <OptionCard letter="A" state={reveal ? "dimmed" : "idle"} tabIndex={-1}>HB</OptionCard>
        <OptionCard letter="B" state={reveal ? "correct" : "idle"} tabIndex={-1}>2H</OptionCard>
        <OptionCard letter="C" state={reveal ? "incorrect" : "selected"} tabIndex={-1}>2B</OptionCard>
        <div className="sp-how__badge" data-on={reveal || undefined}><MasteryBadge score={67} /></div>
      </div>
    ),
  },
  {
    n: "04",
    title: "Cards come back when they should",
    text: (
      <>
        <p>
          Rate each flashcard Again, Hard, Good or Easy. The scheduler (<strong>FSRS</strong>) picks the next
          review so you still remember about <strong>9 cards in 10</strong> when it comes back.
        </p>
        <p>Again brings the card back in ten minutes.</p>
      </>
    ),
    ui: ({ flipped, onFlip }) => (
      <div className="sp-hrow__cards">
        <div className="sp-deck">
          <span className="sp-deck__under" aria-hidden />
          <span className="sp-deck__under" aria-hidden />
          <Flashcard
            deck="Engineering drawing · 2 of 6 · tap to flip"
            front="What does a T-square draw?"
            back="Horizontal lines, by sliding its head along the edge of the board."
            flipped={flipped}
            onFlip={onFlip}
          />
        </div>
        <RatingDock interval={4} />
      </div>
    ),
  },
];

function usePinned(): boolean {
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(PIN_QUERY);
    const sync = () => setPinned(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return pinned;
}

/**
 * Homepage "How it works". On a laptop the section holds still while a paper plane flies the dashed route
 * through four stops, and each stop swaps in the real component doing that job: the quiz reveals its answer
 * and the flashcard turns over as you arrive. Elsewhere it is four plain rows, every answer already shown.
 */
export function HowItWorks({ minutes, onMinutes }: { minutes: number; onMinutes: (m: number) => void }) {
  const pinned = usePinned();
  const [step, setStep] = useState(0);
  const [reveal, setReveal] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const pinRef = useRef<HTMLDivElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const planeRef = useRef<HTMLDivElement>(null);
  const trailRef = useRef<SVGPathElement>(null);

  useEffect(() => {
    if (!pinned) return;
    let ctx: gsap.Context | null = null;
    let frame = 0;
    const build = () => {
      ctx?.revert();
      ctx = gsap.context(() => {
        const path = pathRef.current!;
        const length = path.getTotalLength();
        gsap.set(trailRef.current, { strokeDasharray: length, strokeDashoffset: length });
        const tl = gsap.timeline({
          defaults: { ease: "none" },
          scrollTrigger: {
            trigger: pinRef.current,
            start: () => `top ${navOffset()}px`,
            end: () => `+=${Math.round(window.innerHeight * 2.4)}`,
            pin: true,
            scrub: 0.6,
            invalidateOnRefresh: true,
            onUpdate: ({ progress: p }) => {
              setStep(Math.min(3, Math.round(p * 3)));
              setReveal(p >= 0.6);
              setFlipped(p >= 0.94);
            },
          },
        });
        tl.to(planeRef.current, { motionPath: { path, align: path, alignOrigin: [0.5, 0.5] }, duration: 1 }, 0)
          .to(trailRef.current, { strokeDashoffset: 0, duration: 1 }, 0);
      }, pinRef);
    };
    // Child effects run before the page's smoother exists: build on the next frame, and again whenever it starts or stops.
    frame = requestAnimationFrame(build);
    window.addEventListener(SMOOTH_EVENT, build);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener(SMOOTH_EVENT, build);
      ctx?.revert();
    };
  }, [pinned]);

  const state = (): StepState => ({
    reveal: pinned ? reveal : true,
    // Rows leave the card in the visitor's hands.
    flipped: pinned ? flipped : undefined,
    onFlip: setFlipped,
    minutes,
    setMinutes: onMinutes,
  });

  if (!pinned) {
    return (
      <section id="how" className="sp-wsection sp-wsection--tight">
        <h2 className="sp-wsection__title">How it works</h2>
        {STEPS.map((s, i) => (
          <div key={s.n} className={"sp-hrow" + (i % 2 ? " sp-hrow--flip" : "")}>
            <div className="sp-hrow__text">
              <h3>{s.title}</h3>
              {s.text}
            </div>
            <div className="sp-hrow__ui">{s.ui(state())}</div>
          </div>
        ))}
      </section>
    );
  }

  return (
    <section id="how" className="sp-how">
      <div ref={pinRef} className="sp-how__pin">
        <div className="sp-how__in">
          <div className="sp-how__rail" aria-hidden>
            <svg viewBox="0 0 48 468" width="48" height="468" fill="none">
              <path ref={pathRef} d={PATH} className="sp-how__route" />
              <path ref={trailRef} d={PATH} className="sp-how__trail" />
              {STOPS.map((y, i) => (
                <circle key={y} cx="24" cy={y} r="7" className="sp-how__stop" data-on={i <= step || undefined} />
              ))}
            </svg>
            <div ref={planeRef} className="sp-how__plane"><Illustration name="plane" size={44} /></div>
          </div>

          <div className="sp-how__copy">
            <h2 className="sp-wsection__title">How it works</h2>
            <ol className="sp-how__texts">
              {STEPS.map((s, i) => (
                <li key={s.n} className="sp-how__text sp-hrow__text" data-on={i === step || undefined} aria-current={i === step ? "step" : undefined}>
                  <h3>{s.title}</h3>
                  {s.text}
                </li>
              ))}
            </ol>
          </div>

          <div className="sp-how__stage">
            {STEPS.map((s, i) => (
              <div key={s.n} className="sp-how__ui" data-on={i === step || undefined} inert={i !== step}>
                {s.ui(state())}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
