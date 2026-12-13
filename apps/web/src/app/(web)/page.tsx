"use client";

import {
  Button, Card, Flashcard, Illustration, MasteryBadge, MinutesPicker, OptionCard, RatingDock, Roadmap, WebHero, planDays,
} from "@/components/ds";
import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/components/providers/auth";
import { DEMO_HREF, SiteFooter, SiteNav, START } from "@/components/web/site";
import { PlanBoard } from "@/components/web/PlanBoard";
import { captureAttribution } from "@/features/early-access/attribution";
import { isPrelaunch } from "@/lib/env";

/** One "How it works" row: a numbered explanation beside the real component doing that job. */
function HowRow({ n, title, children, ui, flip }: { n: string; title: string; children: ReactNode; ui: ReactNode; flip?: boolean }) {
  return (
    <div className={"sp-hrow" + (flip ? " sp-hrow--flip" : "")}>
      <div className="sp-hrow__text">
        <span className="sp-hrow__n">{n}</span>
        <h3>{title}</h3>
        {children}
      </div>
      <div className="sp-hrow__ui">{ui}</div>
    </div>
  );
}

/**
 * Web · WebHomePage: shows the product instead of describing it. Every number on this page is
 * what the code runs on; check "The rules, written down" against plan.ts, the API scheduler and
 * the quiz defaults before changing either side.
 */
export default function HomePage() {
  const { session } = useAuth();
  const [minutes, setMinutes] = useState(30);
  const start = session
    ? { href: "/today", label: "Open the app" }
    : isPrelaunch ? START : { href: "/login?mode=signup", label: "Start a plan" };
  // Visitors arrive here from posts and shared links: keep the tags for the early-access form.
  useEffect(() => { captureAttribution(window.location.search); }, []);

  const actions = (size: "lg", quiet: "secondary" | "ghost") => (
    <>
      <Button size={size} iconEnd="chevron-right" href={start.href}>{start.label}</Button>
      {session ? null : <Button size={size} variant={quiet} href={DEMO_HREF}>Try the demo first</Button>}
    </>
  );

  return (
    <div className="min-h-dvh bg-canvas">
      <SiteNav links={[{ label: "How it works", href: "#how" }, { label: "The rules", href: "#rules" }]} />
      <main>
        <WebHero
          title="Learn one topic properly"
          description="Type what you want to learn and how many minutes you have a day. StudyPilot turns it into a roadmap of short lessons, a quiz after each one, and flashcards that come back on a schedule."
          actions={actions("lg", "secondary")}
          note={isPrelaunch && !session ? "Free. In early testing with a small group of students." : "Free. No ads. Works in the browser on your phone and laptop."}
          art={<PlanBoard minutes={minutes} onMinutes={setMinutes} />}
        />

        <section id="how" className="sp-wsection sp-wsection--tight">
          <h2 className="sp-wsection__title">How it works</h2>

          <HowRow
            n="01"
            title="You set the pace"
            ui={<Card surface="outlined"><MinutesPicker value={minutes} onChange={setMinutes} /></Card>}
          >
            <p>
              Pick your daily minutes and the plan length follows:{" "}
              <strong>30 minutes a day gives a {planDays(30)}-day plan</strong>, 60 minutes gives {planDays(60)} days.
            </p>
            <p>Try it: the number on the right is the same calculation the app uses.</p>
          </HowRow>

          <HowRow
            n="02"
            title="One lesson at a time"
            flip
            ui={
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
            }
          >
            <p>
              Your goal becomes ordered modules of topics. Each topic is one lesson (objectives, a worked example,
              common mistakes) at Simpler, Standard or Deep dive depth.
            </p>
            <p>Finished topics turn green and keep their quiz score.</p>
          </HowRow>

          <HowRow
            n="03"
            title="A short quiz, then you know"
            ui={
              <div className="sp-hrow__quiz" aria-label="Example quiz question with its answer revealed">
                <p className="type-title m-0">Which pencil is best for construction lines?</p>
                <OptionCard letter="A" state="dimmed">HB</OptionCard>
                <OptionCard letter="B" state="correct">2H</OptionCard>
                <OptionCard letter="C" state="incorrect">2B</OptionCard>
                <div><MasteryBadge score={67} /></div>
              </div>
            }
          >
            <p>
              After each lesson, a five-question quiz. Your score becomes the topic&apos;s mastery:{" "}
              <strong>85% and up is Mastered</strong>. Wrong answers show the right one straight away, and go to
              your review list.
            </p>
          </HowRow>

          <HowRow
            n="04"
            title="Cards come back when they should"
            flip
            ui={
              <div className="sp-hrow__cards">
                <div className="sp-deck">
                  <span className="sp-deck__under" aria-hidden />
                  <span className="sp-deck__under" aria-hidden />
                  <Flashcard
                    deck="Engineering drawing · 2 of 6 · tap to flip"
                    front="What does a T-square draw?"
                    back="Horizontal lines, by sliding its head along the edge of the board."
                  />
                </div>
                <RatingDock interval={4} />
              </div>
            }
          >
            <p>
              Rate each flashcard Again, Hard, Good or Easy. The scheduler (<strong>FSRS</strong>) picks the next
              review so you still remember about <strong>9 cards in 10</strong> when it comes back.
            </p>
            <p>Again brings the card back in ten minutes.</p>
          </HowRow>
        </section>

        <section id="rules" className="sp-wsection sp-wsection--tight">
          <h2 className="sp-wsection__title">The rules, written down</h2>
          <p className="sp-wsection__desc sp-rules__lede">No black box. This is what the app does with your time and your answers.</p>
          <dl className="sp-rules">
            <div><dt>Plan length</dt><dd><code>900 ÷ daily minutes</code>, kept between 10 and 60 days</dd></div>
            <div><dt>Topics</dt><dd>Ordered modules, paced to your daily minutes; topics that depend on others come after them</dd></div>
            <div>
              <dt>Quiz</dt>
              <dd>5 questions a topic · <code>≥85%</code> Mastered · <code>70–84%</code> Competent · below that, Developing</dd>
            </div>
            <div><dt>Flashcards</dt><dd>FSRS scheduling aimed at <code>90%</code> recall; Again repeats the card in 10 minutes</dd></div>
            <div><dt>Study time</dt><dd>Counted only while the lesson tab is open and the timer isn&apos;t paused</dd></div>
            <div><dt>Your data</dt><dd>Plans, lessons, quizzes and cards sync to your account. Reader notes and bookmarks stay in this browser.</dd></div>
          </dl>
        </section>

        <section className="sp-wsection sp-wsection--end">
          <div className="sp-end">
            <div className="sp-end__copy">
              <Illustration name="plane" size={72} animated />
              <div>
                <h2>Start with fifteen minutes a day.</h2>
                <p>You can change your daily minutes later in your profile.</p>
              </div>
            </div>
            <div className="sp-end__actions">{actions("lg", "ghost")}</div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
