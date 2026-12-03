"use client";

import Link from "next/link";
import { Suspense } from "react";
import { ThemeSwitcher, WebAuthLayout } from "@/components/ds";
import { SiteFooter } from "@/components/web/site";
import { AuthFields, useAuthForm } from "@/features/auth/auth-form";

/** Web · WebSignIn: sign in and create account on desktop. */
function WebSignIn() {
  const form = useAuthForm();
  const { up } = form;
  return (
    <div className="bg-canvas">
      <div className="grid min-h-dvh">
        <WebAuthLayout
          homeHref="/"
          title={up ? "Create your account" : "Welcome back"}
          description={up ? "Your first plan is a minute away." : "Sign in to pick up where you left off."}
          topRight={<ThemeSwitcher compact />}
          quote="A little every day beats a lot once a week."
          quoteBy="The StudyPilot way"
          footer={
            <p className="type-caption m-0 text-center text-ink-muted">
              <Link href="/" className="type-label text-primary-ink">← Back to the homepage</Link>
            </p>
          }
        >
          <AuthFields form={form} surface="web" />
        </WebAuthLayout>
      </div>
      <SiteFooter />
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <WebSignIn />
    </Suspense>
  );
}
