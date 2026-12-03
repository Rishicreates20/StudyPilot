"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, NoticeBanner } from "@/components/ds";
import { useAuth } from "@/components/providers/auth";
import { Frame } from "@/components/shell/frame";
import { ScreenSkeleton } from "@/components/shell/states";

/** Where Google sign-in and email confirmation links land. supabase-js exchanges the code from the URL. */
function Callback() {
  const { session } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [slow, setSlow] = useState(false);
  const next = params.get("next");
  const error = params.get("error_description");

  useEffect(() => {
    if (session) router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : "/today");
  }, [session, next, router]);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(t);
  }, []);

  return (
    <Frame>
      <main className="app-main" style={{ paddingTop: 24 }}>
        {error || slow ? (
          <NoticeBanner tone="error" title="We couldn't sign you in">
            <div className="app-stack app-stack--sm">
              <span>{error ?? "The link may have expired or been opened on another device."}</span>
              <div>
                <Button size="sm" variant="secondary" href="/sign-in">Back to sign in</Button>
              </div>
            </div>
          </NoticeBanner>
        ) : (
          <ScreenSkeleton />
        )}
      </main>
    </Frame>
  );
}

export default function CallbackPage() {
  return (
    <Suspense>
      <Callback />
    </Suspense>
  );
}
