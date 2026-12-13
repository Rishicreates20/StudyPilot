"use client";

import { Suspense } from "react";
import { Footer, Logo, Scene, ThemeSwitcher } from "@/components/ds";
import { Frame } from "@/components/shell/frame";
import { TypeHeadline } from "@/components/shell/type-headline";
import { AuthFields, useAuthForm } from "@/features/auth/auth-form";

/** App · AuthScreen: sign in and create account at phone size. */
function AuthScreen() {
  const form = useAuthForm();
  const { up, isPreview } = form;
  return (
    <Frame>
      <div className="flex-1">
        <section className="sp-enter relative px-4 pt-3.5 pb-1">
          <div className="app-row app-row--between">
            <Logo size="sm" />
            <ThemeSwitcher compact />
          </div>
          <div className="sp-stage app-auth-stage -mx-1 mt-2.5 mb-3 px-2.5 pt-2.5 pb-1">
            <Scene name="signin" />
          </div>
          <TypeHeadline
            className="sp-display app-h1 mt-1 mb-1.5"
            text={up ? (isPreview ? "Keep your progress" : "Start your study plan") : "Welcome back"}
          />
          <p className="m-0 text-ink-muted">
            {up ? "A day-by-day roadmap, lessons, quizzes and flashcards, free." : "Pick up right where you left off."}
          </p>
        </section>
        <main className="sp-enter px-4 py-2" style={{ ["--i" as string]: 1 }}>
          <AuthFields form={form} surface="app" />
        </main>
        <Footer authorHref="https://rishicreates20.github.io/portfolio" />
      </div>
    </Frame>
  );
}

export default function SignInPage() {
  return (
    <Suspense>
      <AuthScreen />
    </Suspense>
  );
}
