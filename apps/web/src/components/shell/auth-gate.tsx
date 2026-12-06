"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { NoticeBanner } from "@/components/ds";
import { useAuth } from "@/components/providers/auth";
import { isAuthConfigured } from "@/lib/env";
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
  if (!session) {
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
