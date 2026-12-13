"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Footer, Icon, NoticeBanner, Scene } from "@/components/ds";
import { useAuth } from "@/components/providers/auth";
import { Frame } from "@/components/shell/frame";
import { TypeHeadline } from "@/components/shell/type-headline";
import { useSignOutOnArrival } from "@/features/auth/sign-out";
import { getSupabase } from "@/lib/supabase";
import { isAuthConfigured, isDemo, isPrelaunch } from "@/lib/env";

/** App · AppSignOut: shown right after Sign out in Profile. Says plainly what is kept. */
export default function SignedOutPage() {
  const router = useRouter();
  const { done, wasPreview } = useSignOutOnArrival();
  const { demoSignIn } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function preview() {
    if (isDemo) {
      demoSignIn("");
      router.replace("/onboarding");
      return;
    }
    setBusy(true);
    const { error: e } = await getSupabase().auth.signInAnonymously();
    setBusy(false);
    if (e) setError("Preview mode isn't available right now. Sign in or create a free account instead.");
    else router.replace("/onboarding");
  }

  return (
    <Frame>
      <div className="sp-enter sp-stage app-auth-stage m-3 p-3.5">
        <Scene name="signout" />
      </div>
      <main className="sp-enter grid flex-1 content-start gap-3.5 px-5 py-2" style={{ ["--i" as string]: 1 }}>
        <TypeHeadline className="sp-display app-h1" text={done ? "You're signed out" : "Signing you out…"} />
        <p className="type-body-lg m-0 text-ink-muted">See you for tomorrow&apos;s lesson.</p>
        <Card surface="outlined" padding="sm">
          <ul className="m-0 grid list-none gap-2.5 p-0">
            {wasPreview ? (
              <li className="flex gap-2.5">
                <span className="text-developing"><Icon name="circle-alert" size={18} /></span>
                Preview progress wasn&apos;t linked to an account, so it can&apos;t be opened again.
              </li>
            ) : (
              <li className="flex gap-2.5">
                <span className="text-mastered"><Icon name="cloud" size={18} /></span>
                Your goals, roadmap, progress and study time are saved to your account.
              </li>
            )}
            <li className="flex gap-2.5">
              <span className="text-ink-muted"><Icon name="smartphone" size={18} /></span>
              Only your theme and language choice stay on this phone.
            </li>
          </ul>
        </Card>
        {error ? <NoticeBanner tone="error">{error}</NoticeBanner> : null}
      </main>
      <div className="grid gap-2.5 px-5 pt-2 pb-2">
        <Button size="lg" fullWidth iconEnd="chevron-right" onClick={() => router.push("/sign-in")}>Sign in again</Button>
        {isPrelaunch ? null : (
          <Button size="lg" variant="ghost" fullWidth loading={busy} disabled={!done || !isAuthConfigured} onClick={preview}>
            Use without an account
          </Button>
        )}
      </div>
      <Footer authorHref="https://rishicreates20.github.io/portfolio" />
    </Frame>
  );
}
