"use client";

/**
 * Sign in / create account, shared by the app's AuthScreen (/sign-in) and the website's WebSignIn (/login).
 * Only the logic and the form fields (Core components) are shared; each surface keeps its own layout.
 */
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, Input, NoticeBanner, PasswordInput, SegmentedControl } from "@/components/ds";
import { useAuth } from "@/components/providers/auth";
import { useToast } from "@/components/providers/toast";
import { getSupabase } from "@/lib/supabase";
import { isAuthConfigured, isDemo, isPrelaunch } from "@/lib/env";

export type Mode = "signin" | "signup";

export function strengthOf(pw: string): 0 | 1 | 2 | 3 {
  if (pw.length < 8) return 0;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  return pw.length >= 12 && kinds >= 3 ? 3 : kinds >= 2 ? 2 : 1;
}

export function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/today";
}


export function useAuthForm() {
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const { session, isPreview, demoSignIn } = useAuth();
  const urlMode: Mode = params.get("mode") === "signup" ? "signup" : "signin";
  const [mode, setMode] = useState<Mode>(urlMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"" | "email" | "google" | "demo" | "reset">("");
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  const [notice, setNotice] = useState<string | null>(null);
  const next = safeNext(params.get("next"));
  const up = mode === "signup";

  useEffect(() => {
    setMode(urlMode);
  }, [urlMode]);

  // Coming back from Google with the browser's Back button restores this page from cache with the
  // button still spinning; clear it so the learner can try again or use email.
  useEffect(() => {
    const reset = (e: PageTransitionEvent) => { if (e.persisted) setBusy(""); };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  // A signed-in (non-preview) learner has nothing to do here.
  useEffect(() => {
    if (session && (!isPreview || isDemo)) router.replace(next);
  }, [session, isPreview, router, next]);

  /** Demo build: every way in starts the same pretend session. */
  function enterDemo(to: string) {
    demoSignIn(name.trim());
    router.replace(to);
  }

  function validate(): boolean {
    const e: typeof errors = {};
    if (!/^\S+@\S+\.\S+$/.test(email)) e.email = "Enter your email address, like name@school.in.";
    if (up && password.length < 8) e.password = "Use at least 8 characters.";
    if (!up && !password) e.password = "Enter your password.";
    setErrors(e);
    return !e.email && !e.password;
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (isDemo) return enterDemo(up ? "/onboarding" : next);
    if (!validate()) return;
    setBusy("email");
    setNotice(null);
    try {
      const sb = getSupabase();
      if (up && isPreview) {
        // Keep everything made in preview: attach an email and password to the anonymous account.
        const { error } = await sb.auth.updateUser({ email, password, data: { full_name: name || undefined } });
        if (error) throw error;
        setNotice("Check your inbox to confirm your email. Your progress is already saved to this account.");
      } else if (up) {
        const { data, error } = await sb.auth.signUp({
          email,
          password,
          options: { data: { full_name: name || undefined }, emailRedirectTo: `${location.origin}/auth/callback?next=/onboarding` },
        });
        if (error) throw error;
        if (!data.session) setNotice("We've sent you a link to confirm your email. Open it on this device to continue.");
        else router.replace("/onboarding");
      } else {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace(next);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (/invalid login/i.test(msg)) setErrors({ password: "That email and password don't match. Try again or reset your password." });
      else if (/already registered|already been registered/i.test(msg)) setErrors({ email: "There's already an account with this email. Sign in instead." });
      else if (/fetch|network/i.test(msg)) toast({ tone: "error", message: "We couldn't reach the sign-in service. Check your connection." });
      else setErrors({ form: msg || "That didn't work. Try again." });
    } finally {
      setBusy("");
    }
  }

  async function google() {
    if (isDemo) return enterDemo("/onboarding");
    setBusy("google");
    const { error } = await getSupabase().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    if (error) {
      setBusy("");
      setErrors({ form: "Google sign-in isn't available right now. Use your email instead." });
    }
  }

  async function demo() {
    if (isDemo) return enterDemo("/onboarding");
    setBusy("demo");
    const { error } = await getSupabase().auth.signInAnonymously();
    setBusy("");
    if (error) setErrors({ form: "The demo isn't available right now. Create a free account instead." });
    else router.replace("/onboarding");
  }

  async function forgot() {
    if (isDemo) {
      setNotice("Password resets aren't part of the demo.");
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setErrors({ email: "Enter your email first, and we'll send you a reset link." });
      return;
    }
    setBusy("reset");
    const { error } = await getSupabase().auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/reset-password` });
    setBusy("");
    if (error) setErrors({ form: error.message });
    else setNotice("If there's an account for that email, a reset link is on its way.");
  }

  const switchMode = (v: Mode) => {
    setMode(v);
    setErrors({});
    setNotice(null);
  };
  return {
    mode, up, name, setName, email, setEmail, password, setPassword, busy, errors, notice, session, isPreview,
    switchMode, submit, google, demo, forgot,
  };
}

/** The form itself, from Core components only. `surface` picks the small differences between app and website. */
export function AuthFields({ form, surface }: { form: ReturnType<typeof useAuthForm>; surface: "app" | "web" }) {
  const { mode, up, name, setName, email, setEmail, password, setPassword, busy, errors, notice, session, isPreview } = form;
  return (
    <form style={{ display: "grid", gap: 16 }} onSubmit={form.submit} noValidate suppressHydrationWarning>
      {!isAuthConfigured ? (
        <NoticeBanner tone="error" title="Sign-in isn't set up">
          Add your Supabase URL and anon key to apps/web/.env.local.
        </NoticeBanner>
      ) : null}
      {isDemo ? (
        <NoticeBanner tone="info" title="This is a demo">
          Any email and password works, or skip them and tap Sign in. Everything uses sample data.
        </NoticeBanner>
      ) : null}
      {notice ? <NoticeBanner tone="success">{notice}</NoticeBanner> : null}
      {errors.form ? <NoticeBanner tone="error">{errors.form}</NoticeBanner> : null}
      {isPrelaunch && up && !isPreview ? (
        <NoticeBanner tone="info" title="Invite-only for now">
          Create your account with the email address your invitation went to. Not invited yet?{" "}
          <Link href="/early-access" className="text-primary-ink">Join early access</Link>.
        </NoticeBanner>
      ) : null}
      <SegmentedControl
        label="Account"
        fullWidth
        value={mode}
        onChange={(v) => form.switchMode(v as Mode)}
        options={[
          { value: "signin", label: "Sign in" },
          { value: "signup", label: "Create account" },
        ]}
      />
      {isPreview ? null : (
        <Button variant="secondary" size="lg" fullWidth icon="globe" loading={busy === "google"} onClick={form.google} disabled={!isAuthConfigured}>
          Continue with Google
        </Button>
      )}
      <div className="sp-divider">or with email</div>
      {up ? <Input label="Your name" placeholder="e.g. Alex Rao" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /> : null}
      <Input
        label="Email"
        type="email"
        icon="mail"
        placeholder="name@school.in"
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={errors.email}
      />
      <PasswordInput
        label={up ? "Create a password" : "Password"}
        placeholder={up ? "At least 8 characters" : "Your password"}
        autoComplete={up ? "new-password" : "current-password"}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        strength={up ? strengthOf(password) : undefined}
        error={errors.password}
      />
      {up ? null : (
        <button type="button" className="app-link-button justify-self-end type-label" onClick={form.forgot} disabled={busy === "reset"}>
          {busy === "reset" ? "Sending…" : "Forgot password?"}
        </button>
      )}
      <Button type="submit" size="lg" fullWidth iconEnd="chevron-right" loading={busy === "email"} disabled={!isAuthConfigured}>
        {busy === "email" ? (up ? "Creating account…" : "Signing in…") : up ? (isPreview ? "Save my progress" : "Create account") : "Sign in"}
      </Button>
      {session || surface === "web" || isPrelaunch ? null : (
        <Button variant="ghost" fullWidth onClick={form.demo} loading={busy === "demo"} disabled={!isAuthConfigured}>
          Try the demo first
        </Button>
      )}
      {up ? (
        <p className="type-caption text-ink-muted m-0 text-center">
          By creating an account you confirm you&apos;re 18 or older and agree to the{" "}
          <Link href="/terms" className="text-primary-ink">Terms</Link> and{" "}
          <Link href="/privacy" className="text-primary-ink">Privacy notice</Link>.
        </p>
      ) : null}
    </form>
  );
}
