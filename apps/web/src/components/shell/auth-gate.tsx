"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { NoticeBanner } from "@/components/ds";
import { useAuth } from "@/components/providers/auth";
import { isAuthConfigured } from "@/lib/env";
import { Frame } from "./frame";
import { ProfileSync } from "./profile-sync";
import { ScreenSkeleton } from "./states";

/** Private routes need a session; without one the learner goes to sign in and comes back afterwards. */
export function AuthGate({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (session === null && isAuthConfigured) router.replace(`/sign-in?next=${encodeURIComponent(pathname)}`);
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
      {children}
    </>
  );
}
