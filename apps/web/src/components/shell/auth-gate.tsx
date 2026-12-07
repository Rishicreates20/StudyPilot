"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Button, NoticeBanner } from "@/components/ds";
import { useAuth } from "@/components/providers/auth";
import { isApiError } from "@/lib/api/errors";
import { useMe } from "@/lib/api/queries";
import { isAuthConfigured, isPrelaunch } from "@/lib/env";
import { Frame } from "./frame";
import { LowDataSync } from "./low-data-sync";
import { ProfileSync } from "./profile-sync";
import { ScreenSkeleton } from "./states";
import { welcomeSeen } from "@/features/auth/welcome";

/** Private routes need a session; without one the learner goes to sign in (via the welcome cards on a first visit). */
export function AuthGate({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  // Invite-only early access (INVITE_ONLY on the API): the profile request answers 403 INVITE_REQUIRED.
  const me = useMe({ enabled: Boolean(session) });

  useEffect(() => {
    if (session === null && isAuthConfigured) {
      // First visit on this device: the welcome cards, then sign in. Afterwards straight to sign in.
      router.replace(welcomeSeen() ? `/sign-in?next=${encodeURIComponent(pathname)}` : "/welcome");
    }
  }, [session, router, pathname]);

  if (!isAuthConfigured) {
    return (
      <Frame>
        <main className="app-main" style={{ paddingTop: 24 }}>
          <NoticeBanner tone="error" title="Sign-in isn't set up">
            Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to apps/web/.env.local, then restart the app.
          </NoticeBanner>
        </main>
      </Frame>
    );
  }
  if (session && isApiError(me.error, "INVITE_REQUIRED")) {
    return <InviteRequired email={session.user?.email} />;
  }
  // Before launch, wait for the profile so an uninvited visitor never sees half-loaded screens.
  if (!session || (isPrelaunch && me.isPending)) {
    return (
      <Frame>
        <main className="app-main" style={{ paddingTop: 24 }}>
          <ScreenSkeleton />
        </main>
      </Frame>
    );
  }
  return (
    <>
      <ProfileSync />
      <LowDataSync />
      {children}
    </>
  );
}

function InviteRequired({ email }: { email?: string }) {
  return (
    <Frame>
      <main className="app-main grid content-start gap-4" style={{ paddingTop: 24 }}>
        <h1 className="sp-display app-h1 m-0">You&apos;re early</h1>
        <NoticeBanner tone="info" title="StudyPilot is invite-only for now">
          {email ? (
            <>We let students in a small group at a time, and <strong>{email}</strong> isn&apos;t invited yet. </>
          ) : (
            <>We let students in a small group at a time, and this account isn&apos;t invited yet. </>
          )}
          If your invitation went to another address, sign out and use that one.
        </NoticeBanner>
        <div className="grid gap-2.5">
          <Button size="lg" fullWidth href="/early-access" iconEnd="chevron-right">Join early access</Button>
          <Button size="lg" variant="secondary" fullWidth href="/signed-out">Sign out</Button>
        </div>
      </main>
    </Frame>
  );
}
