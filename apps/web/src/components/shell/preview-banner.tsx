"use client";

import Link from "next/link";
import { NoticeBanner } from "@/components/ds";
import { useAuth } from "@/components/providers/auth";

/** Shown while the learner is trying the demo (an anonymous account). */
export function PreviewBanner() {
  const { isPreview } = useAuth();
  if (!isPreview) return null;
  return (
    <NoticeBanner tone="info" title="Preview mode" icon="cloud-off">
      <Link href="/sign-in?mode=signup">Sign in</Link> to sync study time across devices.
    </NoticeBanner>
  );
}
