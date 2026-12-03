"use client";

import Link from "next/link";
import { NoticeBanner } from "@/components/ds";
import { useAuth } from "@/components/providers/auth";
import { isDemo } from "@/lib/env";

/** Shown while the learner is trying the demo (an anonymous account). */
export function PreviewBanner() {
  const { isPreview } = useAuth();
  if (!isPreview) return null;
  if (isDemo) {
    return (
      <NoticeBanner tone="info" title="Demo with sample data" icon="cloud-off">
        Nothing here is real AI output, and changes stay in this browser only.
      </NoticeBanner>
    );
  }
  return (
    <NoticeBanner tone="info" title="Preview mode" icon="cloud-off">
      <Link href="/sign-in?mode=signup">Sign in</Link> to sync study time across devices.
    </NoticeBanner>
  );
}
