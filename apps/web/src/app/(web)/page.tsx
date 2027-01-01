"use client";

import { Button, Illustration, SourceCard, WebHero } from "@/components/ds";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/providers/auth";
import { DEMO_HREF, SiteFooter, SiteNav, START } from "@/components/web/site";
import { PlanBoard } from "@/components/web/PlanBoard";
import { captureAttribution } from "@/features/early-access/attribution";
import { isPrelaunch } from "@/lib/env";
import { HowItWorks } from "@/features/home/how-it-works";
import { LaunchBar } from "@/features/home/launch-bar";
import { SmoothScroll } from "@/features/home/smooth-scroll";

/**
 * Web · WebHomePage: shows the product instead of describing it. Every number on this page is
 * what the code runs on; check "The rules, written down" against plan.ts, the API scheduler and
 * the quiz defaults before changing either side.
 */
export default function HomePage() {
  const { session } = useAuth();
  // One daily-minutes value: the hero board and the How it works picker move together.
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
      <SmoothScroll>
        <LaunchBar />
        <main>
          <div className="sp-grid sp-heroband">
            <WebHero
              title="Learn one topic properly"
              description="Type what you want to learn and how many minutes you have a day. StudyPilot turns it into a roadmap of short lessons, a quiz after each one, and flashcards that come back on a schedule."
              actions={actions("lg", "secondary")}
              note={isPrelaunch && !session ? "Free. In early testing with a small group of students." : "Free. No ads. Works in the browser on your phone and laptop."}
              art={<PlanBoard minutes={minutes} onMinutes={setMinutes} />}
            />
          </div>

          <HowItWorks minutes={minutes} onMinutes={setMinutes} />

          <section className="sp-wsection sp-wsection--tight sp-split">
            <div>
              <h2 className="sp-wsection__title">Bring your own notes</h2>
              <p className="sp-wsection__desc">
                Upload class notes, even a scanned PDF, and StudyPilot builds the plan and the quizzes from them.
                Videos, links and assignments sit next to the plan in your Vault.
              </p>
            </div>
            <ul className="sp-split__list" aria-label="Example Vault">
              <li><SourceCard type="note" title="Chapter 4 — Index laws" meta="PDF" status="ready" /></li>
              <li><SourceCard type="video" title="Index laws, worked examples" meta="youtube.com" /></li>
              <li><SourceCard type="assignment" title="Algebra worksheet 3" meta="Worksheet" status="due" statusLabel="Due Friday" /></li>
            </ul>
          </section>

          <section className="sp-wsection sp-wsection--tight sp-langs">
            <div>
              <h2 className="sp-wsection__title">In your language</h2>
              <p className="sp-wsection__desc">
                Lessons and study notes can be written in English, Hindi or Odia. Choose yours when you set up a plan.
              </p>
            </div>
            <ul className="sp-langs__list" aria-label="The same lesson title in three languages">
              <li lang="en"><span>English</span>Linear equations</li>
              <li lang="hi"><span>हिन्दी</span>रैखिक समीकरण</li>
              <li lang="or"><span>ଓଡ଼ିଆ</span>ରୈଖିକ ସମୀକରଣ</li>
            </ul>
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
      </SmoothScroll>
    </div>
  );
}
