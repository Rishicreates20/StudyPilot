"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Logo, Scene, ThemeSwitcher } from "@/components/ds";
import type { SceneName } from "@/components/ds";
import { useAuth } from "@/components/providers/auth";
import { Frame } from "@/components/shell/frame";
import { TypeHeadline } from "@/components/shell/type-headline";
import { WELCOME_SEEN_KEY } from "@/features/auth/welcome";

const CARDS: [SceneName, string, string][] = [
  ["home", "Study with a plan", "Tell us your goal and how many minutes a day you have, and we build the day-by-day route."],
  ["signin", "Learn in short steps", "A lesson, a three-question quiz, done. Then on to the next day."],
  ["signout", "Remember what you learn", "Flashcards come back right when you're about to forget."],
];

/** App · AppWelcome: the first screen on a phone, before sign-in. Shown once per install. */
export default function WelcomePage() {
  const router = useRouter();
  const { session } = useAuth();
  const [i, setI] = useState(0);
  const [scene, title, body] = CARDS[i];

  useEffect(() => {
    if (session) router.replace("/today");
  }, [session, router]);

  function go(to: string) {
    try {
      localStorage.setItem(WELCOME_SEEN_KEY, "1");
    } catch {}
    router.push(to);
  }

  return (
    <Frame>
      <div className="app-row app-row--between px-4 pt-3.5 pb-1">
        <Logo size="sm" />
        <ThemeSwitcher compact />
      </div>
      <div className="sp-stage app-auth-stage mx-3 mt-2 px-2.5 pt-2.5 pb-1">
        <div key={i} className="sp-enter">
          <Scene name={scene} />
        </div>
      </div>
      <main key={"m" + i} className="sp-enter grid flex-1 content-start gap-3 px-6 py-3" style={{ ["--i" as string]: 1 }}>
        <TypeHeadline className="sp-display app-h1" text={title} />
        <p className="type-body-lg m-0 text-ink-muted">{body}</p>
        <div role="tablist" aria-label="Welcome cards" className="mt-2 flex gap-2">
          {CARDS.map((_, n) => (
            <button
              key={n}
              type="button"
              role="tab"
              aria-selected={n === i}
              aria-label={`Card ${n + 1}`}
              onClick={() => setI(n)}
              className={"sp-focus h-2.5 rounded-full border-0 p-0 " + (n === i ? "w-7 bg-primary" : "w-2.5 bg-border-strong")}
            />
          ))}
        </div>
      </main>
      <div className="grid gap-2.5 px-5 pb-6">
        <Button size="lg" fullWidth iconEnd="chevron-right" onClick={() => (i < 2 ? setI(i + 1) : go("/sign-in?mode=signup"))}>
          {i < 2 ? "Next" : "Get started"}
        </Button>
        <Button size="lg" variant="ghost" fullWidth onClick={() => go("/sign-in")}>
          I already have an account
        </Button>
      </div>
    </Frame>
  );
}
