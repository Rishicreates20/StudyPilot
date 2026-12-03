"use client";

import { Button, NoticeBanner, WebAuthLayout } from "@/components/ds";
import { SiteFooter } from "@/components/web/site";
import { useSignOutOnArrival } from "@/features/auth/sign-out";

/** Web · WebSignOut: shown after every sign-out on the website. Never auto-redirects. */
export default function LoggedOutPage() {
  const { done, wasPreview } = useSignOutOnArrival();
  return (
    <div className="bg-canvas">
      <div className="grid min-h-dvh">
        <WebAuthLayout
          homeHref="/"
          scene="signout"
          title={done ? "You're signed out" : "Signing you out…"}
          description={
            wasPreview
              ? "Preview progress wasn't linked to an account, so it can't be opened again. Create a free account next time to keep it."
              : "Your plan, progress and study time are saved to your account. See you for tomorrow's lesson."
          }
          quote="Rest is part of the plan."
          quoteBy="StudyPilot"
        >
          <Button size="lg" fullWidth iconEnd="chevron-right" href="/login">Sign in again</Button>
          <Button size="lg" variant="secondary" fullWidth href="/">Back to homepage</Button>
          <NoticeBanner tone="info" title="On a shared computer?">Close this browser window to be safe.</NoticeBanner>
        </WebAuthLayout>
      </div>
      <SiteFooter />
    </div>
  );
}
