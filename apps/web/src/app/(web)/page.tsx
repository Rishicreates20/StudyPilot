"use client";

import {
  Badge, Button, Card, CtaBand, FeatureGrid, Illustration, MobileNav, Panel, PortalFrame, ProgressRing, StatCard, TopBar,
  WebHero, WebSteps,
} from "@/components/ds";
import { useEffect } from "react";
import { useAuth } from "@/components/providers/auth";
import { SiteFooter, SiteNav, START } from "@/components/web/site";
import { captureAttribution } from "@/features/early-access/attribution";
import { isPrelaunch } from "@/lib/env";

/** Web · WebHomePage: explains and converts; the study itself happens in the app. */
export default function HomePage() {
  const { session } = useAuth();
  const start = session
    ? { href: "/today", label: "Open the app" }
    : isPrelaunch ? START : { href: "/login?mode=signup", label: "Start for free" };
  // Visitors arrive here from posts and shared links: keep the tags for the early-access form.
  useEffect(() => { captureAttribution(window.location.search); }, []);
  return (
    <div className="min-h-dvh bg-canvas">
      <SiteNav links={[{ label: "Features", href: "#features" }, { label: "How it works", href: "#how" }]} />
      <main>
        <WebHero
          eyebrow="Your study co-pilot"
          title="Study with a plan you'll finish"
          description="Tell StudyPilot what you want to learn and how long you have each day. You get a day-by-day roadmap, short lessons, quick quizzes and flashcards that come back at the right time."
          actions={
            <>
              <Button size="lg" iconEnd="chevron-right" href={start.href}>{start.label}</Button>
              <Button size="lg" variant="secondary" icon="play" href="#how">See how it works</Button>
            </>
          }
          note={isPrelaunch ? "Now in early testing with a small group of students" : "Works in the browser on your phone and laptop"}
          sceneLabel="A paper plane flying over a desk with books and a mug"
        />

        <section id="features" className="sp-wsection">
          <div className="sp-wsection__head">
            <p className="sp-wsection__eyebrow">What you get</p>
            <h2 className="sp-wsection__title">Everything for one goal, in one place</h2>
          </div>
          <FeatureGrid
            features={[
              { illustration: "target", title: "A plan for your goal", body: "Pick a goal and your daily minutes. We lay out modules and days you can actually keep up with." },
              { illustration: "book", title: "Short, clear lessons", body: "Objectives, worked examples and common mistakes — switch between Simpler, Standard and Deep dive." },
              { illustration: "quiz", title: "Quick quizzes", body: "Check yourself after every topic and see your mastery band straight away." },
              { illustration: "cards", title: "Flashcards that come back", body: "Rate each card Again, Hard, Good or Easy and it returns when you need it." },
              { illustration: "notebook", title: "All your sources together", body: "Keep class notes, videos, links and assignments next to the plan." },
              { illustration: "trophy", title: "Progress you can see", body: "Streaks, mastered topics and study time on one calm dashboard." },
            ]}
          />
        </section>

        <div className="sp-grid border-y border-border">
          <section id="how" className="sp-wsection">
            <div className="sp-wsection__head">
              <p className="sp-wsection__eyebrow">How it works</p>
              <h2 className="sp-wsection__title">From goal to mastered in four steps</h2>
            </div>
            <WebSteps
              steps={[
                { title: "Set your goal", body: "Type what you want to learn and pick your daily minutes." },
                { title: "Get your roadmap", body: "Modules with one topic a day, sized to your time." },
                { title: "Learn and check", body: "Read a short lesson, then take its quiz." },
                { title: "Review and repeat", body: "Flashcards return on schedule until it sticks." },
              ]}
            />
          </section>
        </div>

        <section className="sp-wsection grid items-center gap-16 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div>
            <p className="sp-wsection__eyebrow">On your phone</p>
            <h2 className="sp-wsection__title">Your plan fits in your pocket</h2>
            <p className="sp-wsection__desc">The app keeps today&apos;s lesson one tap away, with your streak, due cards and roadmap below it.</p>
            <ul className="mt-6 grid list-none gap-3.5 p-0">
              {([["clock", "Lessons sized to your daily minutes"], ["cards", "Cards come back right on schedule"], ["trophy", "Streaks and mastery you can see"]] as const).map(([art, text]) => (
                <li key={text} className="type-label flex items-center gap-3.5">
                  <Illustration name={art} size={44} />
                  {text}
                </li>
              ))}
            </ul>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button href={start.href} iconEnd="arrow-up-right">{isPrelaunch && !session ? start.label : "Open on the web"}</Button>
            </div>
          </div>
          {/* An example of the Today screen (sample content, not anyone's data). */}
          <figure className="m-0 rounded-2xl bg-panel-sage p-5" aria-label="Example of the Today screen">
            <PortalFrame height={560} className="pointer-events-none" >
              <TopBar leading={<Illustration name="student" size={36} />} title="Hi, Alex" actions={<Badge tone="neutral" icon="clock">24m today</Badge>} />
              <div className="grid flex-1 content-start gap-3 px-3.5">
                <Panel eyebrow="Up next · Day 3 of 8" title="Linear equations">
                  <Card padding="sm">
                    <div className="flex items-center gap-3">
                      <ProgressRing value={57} size={52} animateOnMount={false} />
                      <strong>4 of 7 sections read</strong>
                    </div>
                  </Card>
                  <Button fullWidth iconEnd="chevron-right" tabIndex={-1}>Continue lesson</Button>
                </Panel>
                <div className="grid grid-cols-2 gap-2.5">
                  <StatCard illustration="clock" size={40} value="12 hrs" label="This month" />
                  <StatCard illustration="target" size={40} value="38%" label="Roadmap" />
                </div>
              </div>
              <MobileNav />
            </PortalFrame>
            <figcaption className="type-caption mt-2 text-center text-ink-muted">Example plan</figcaption>
          </figure>
        </section>

        <div className="px-6 pb-16">
          <CtaBand
            title={isPrelaunch && !session ? "Want in early?" : "Ready for day one?"}
            description={isPrelaunch && !session
              ? "We're letting students in a small group at a time. Join the list and we'll email you."
              : "It takes a minute to set up your first plan."}
            actions={<Button size="lg" variant="secondary" iconEnd="chevron-right" href={start.href}>{start.label}</Button>}
          />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
