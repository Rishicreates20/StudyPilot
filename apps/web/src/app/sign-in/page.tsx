"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Button, Footer, Illustration, Input, Logo, NoticeBanner, PasswordInput, SegmentedControl, ThemeSwitcher,
} from "@/components/ds";
import { useAuth } from "@/components/providers/auth";
import { useToast } from "@/components/providers/toast";
import { Frame } from "@/components/shell/frame";
import { getSupabase } from "@/lib/supabase";
import { isAuthConfigured, isDemo } from "@/lib/env";

type Mode = "signin" | "signup";

function strengthOf(pw: string): 0 | 1 | 2 | 3 {
  if (pw.length < 8) return 0;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  return pw.length >= 12 && kinds >= 3 ? 3 : kinds >= 2 ? 2 : 1;
}

function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/today";
}

function SignIn() {
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const { session, isPreview, demoSignIn } = useAuth();
  const [mode, setMode] = useState<Mode>(params.get("mode") === "signup" ? "signup" : "signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"" | "email" | "google" | "demo" | "reset">("");
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  const [notice, setNotice] = useState<string | null>(null);
  const next = safeNext(params.get("next"));
  const up = mode === "signup";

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

  return (
    <Frame>
      <div style={{ flex: 1 }}>
        <section className="sp-enter sp-grid" style={{ position: "relative", margin: 12, padding: "20px 20px 28px", borderRadius: 32, background: "var(--panel-sage)" }}>
          <div className="app-row app-row--between">
            <Logo size="sm" />
            <ThemeSwitcher compact />
          </div>
          <div style={{ position: "absolute", right: 12, top: 72 }}>
            <Illustration name="plane" size={120} animated float />
          </div>
          <h1 className="sp-display app-h1" style={{ margin: "72px 0 8px", maxWidth: "70%" }}>
            {up ? (isPreview ? "Keep your progress" : "Start your study plan") : "Welcome back"}
          </h1>
          <p className="app-p" style={{ maxWidth: "70%" }}>
            {up ? "A day-by-day roadmap, lessons, quizzes and flashcards, free." : "Pick up right where you left off."}
          </p>
        </section>
        <form className="sp-enter" style={{ ["--i" as string]: 1, padding: "8px 16px", display: "grid", gap: 16 }} onSubmit={submit} noValidate>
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
          <SegmentedControl
            label="Account"
            fullWidth
            value={mode}
            onChange={(v) => {
              setMode(v as Mode);
              setErrors({});
              setNotice(null);
            }}
            options={[
              { value: "signin", label: "Sign in" },
              { value: "signup", label: "Create account" },
            ]}
          />
          {isPreview ? null : (
            <Button variant="secondary" size="lg" fullWidth icon="globe" loading={busy === "google"} onClick={google} disabled={!isAuthConfigured}>
              Continue with Google
            </Button>
          )}
          <div className="app-row app-muted app-caption">
            <span style={{ flex: 1, height: 1, background: "var(--border)" }} />
            or with email
            <span style={{ flex: 1, height: 1, background: "var(--border)" }} />
          </div>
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
            aria-invalid={!!errors.email}
          />
          <PasswordInput
            label={up ? "Create a password" : "Password"}
            placeholder={up ? "At least 8 characters" : "Your password"}
            autoComplete={up ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            strength={up ? strengthOf(password) : undefined}
            error={errors.password}
            aria-invalid={!!errors.password}
          />
          {up ? null : (
            <button type="button" className="app-link-button" style={{ justifySelf: "end", fontSize: 13 }} onClick={forgot} disabled={busy === "reset"}>
              {busy === "reset" ? "Sending…" : "Forgot password?"}
            </button>
          )}
          <Button type="submit" size="lg" fullWidth iconEnd="chevron-right" loading={busy === "email"} disabled={!isAuthConfigured}>
            {busy === "email" ? (up ? "Creating account…" : "Signing in…") : up ? (isPreview ? "Save my progress" : "Create account") : "Sign in"}
          </Button>
          {session ? null : (
            <Button variant="ghost" fullWidth onClick={demo} loading={busy === "demo"} disabled={!isAuthConfigured}>
              Try the demo first
            </Button>
          )}
          {up ? (
            <p className="app-caption app-muted app-p" style={{ textAlign: "center" }}>
              By creating an account you agree to the Terms and Privacy Policy.
            </p>
          ) : null}
        </form>
        <Footer authorHref="https://rishicreates20.github.io/portfolio" />
      </div>
    </Frame>
  );
}

export default function SignInPage() {
  return (
    <Suspense>
      <SignIn />
    </Suspense>
  );
}
