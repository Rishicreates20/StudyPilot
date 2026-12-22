"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button, Chip, Icon, Input, NoticeBanner, Switch, ThemeSwitcher, WebAuthLayout } from "@/components/ds";
import { SiteFooter } from "@/components/web/site";
import { useToast } from "@/components/providers/toast";
import { captureAttribution, type Attribution } from "@/features/early-access/attribution";
import {
  CONSENT_DETAIL, CONSENT_LABEL, EMPTY, GOALS, toRequest, validateEarlyAccess, type EarlyAccessErrors, type EarlyAccessValues,
} from "@/features/early-access/form";
import { api, unwrap } from "@/lib/api/client";
import { errorMessage, isApiError } from "@/lib/api/errors";
import { isDemo } from "@/lib/env";

interface Joined {
  code: string;
  emailSent: boolean;
  /** The address can create an account now; false while it waits for its group. */
  invited: boolean;
}

function FieldError({ id, children }: { id: string; children?: ReactNode }) {
  if (!children) return null;
  return (
    <span className="sp-field__error" id={id} role="alert">
      <Icon name="circle-alert" size={14} />
      {children}
    </span>
  );
}

/** Web · the pre-launch interest form. Public: no account needed. */
export default function EarlyAccessPage() {
  const toast = useToast();
  const [values, setValues] = useState<EarlyAccessValues>(EMPTY);
  const [errors, setErrors] = useState<EarlyAccessErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [joined, setJoined] = useState<Joined | null>(null);
  const attribution = useRef<Attribution>({});
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    attribution.current = captureAttribution(window.location.search);
  }, []);

  const set = <K extends keyof EarlyAccessValues>(k: K, v: EarlyAccessValues[K]) => {
    setValues((prev) => ({ ...prev, [k]: v }));
    if (k in errors) setErrors((prev) => ({ ...prev, [k]: undefined }));
  };

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    setFormError(null);
    const errs = validateEarlyAccess(values);
    setErrors(errs);
    if (Object.values(errs).some(Boolean)) {
      // Move focus to the first problem so keyboard and screen-reader users land on it.
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[aria-invalid='true'], [data-error='true']")?.focus());
      return;
    }
    setBusy(true);
    try {
      const out = isDemo
        ? { referral_code: "DEMO2026", confirmation_email_sent: false, invited: false }
        : await unwrap(api.POST("/api/v1/early-access", { body: toRequest(values, attribution.current) }));
      setJoined({ code: out.referral_code, emailSent: out.confirmation_email_sent, invited: out.invited });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      if (isApiError(e) && e.status === 422 && e.fieldIssue("email")) setErrors({ email: "Check your email address." });
      else setFormError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const shareLink = joined ? `${typeof window === "undefined" ? "" : window.location.origin}/early-access?ref=${joined.code}` : "";

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareLink);
      toast({ tone: "success", message: "Link copied." });
    } catch {
      toast({ tone: "error", message: "Couldn't copy. Select the link and copy it instead." });
    }
  }

  return (
    <div className="bg-canvas">
      <div className="grid min-h-dvh">
        <WebAuthLayout
          homeHref="/"
          title={joined?.invited ? "You're in" : joined ? "You're on the list" : "Join StudyPilot early access"}
          description={
            joined?.invited
              ? "Your early access is ready. Create your account and StudyPilot will build your study plan."
              : joined
              ? "We let students in a small group at a time and will email you when yours opens."
              : "StudyPilot is opening to small groups of students first. Tell us a little about you, and we'll email you when your group starts."
          }
          topRight={<ThemeSwitcher compact />}
          quote="From learning confusion to learning clarity."
          quoteBy="Built with students, one group at a time"
          footer={
            <p className="type-caption m-0 text-center text-ink-muted">
              <Link href="/" className="type-label text-primary-ink">← Back to the homepage</Link>
            </p>
          }
        >
          {joined ? (
            <div style={{ display: "grid", gap: 16 }}>
              {joined.invited ? (
                <>
                  <NoticeBanner tone="success" title="You can start now">
                    Use the same email address you just entered. Your invitation email has this link too.
                  </NoticeBanner>
                  <Button size="lg" fullWidth href="/sign-in?mode=signup" iconEnd="arrow-right">Create your account</Button>
                </>
              ) : (
              <NoticeBanner tone="success" title={joined.emailSent ? "Check your inbox" : "You're in the queue"}>
                {joined.emailSent
                  ? "We've sent you an email. Open it and confirm your address so your invitation reaches you."
                  : "We've saved your details. Your invitation will come to the email address you entered."}
              </NoticeBanner>
              )}
              <Input
                label="Studying with a friend?"
                hint={joined.invited ? "Send them this link so they can join too." : "Send them this link. If they join with it, we'll invite you in the same group."}
                value={shareLink}
                readOnly
                icon="link"
                onFocus={(e) => e.currentTarget.select()}
              />
              <Button variant="secondary" fullWidth icon="copy" onClick={copyLink}>Copy link</Button>
              {joined.invited ? null : <Button fullWidth href="/" iconEnd="arrow-right">Back to the homepage</Button>}
            </div>
          ) : (
            <form ref={formRef} style={{ display: "grid", gap: 16 }} onSubmit={submit} noValidate>
              {isDemo ? (
                <NoticeBanner tone="info" title="This is a demo">Nothing you enter here is sent or saved.</NoticeBanner>
              ) : null}
              {formError ? <NoticeBanner tone="error">{formError}</NoticeBanner> : null}
              <Input label="Your name" autoComplete="name" placeholder="e.g. Priya Sharma" value={values.name}
                onChange={(e) => set("name", e.target.value)} error={errors.name} maxLength={120} />
              <Input label="Email" type="email" icon="mail" autoComplete="email" placeholder="name@college.edu.in"
                value={values.email} onChange={(e) => set("email", e.target.value)} error={errors.email} maxLength={254} />
              <Input label="College or university" autoComplete="organization" placeholder="e.g. KIIT University"
                value={values.college} onChange={(e) => set("college", e.target.value)} error={errors.college} maxLength={160} />
              <Input label="Graduation year" inputMode="numeric" placeholder="e.g. 2027" maxLength={4}
                value={values.gradYear} onChange={(e) => set("gradYear", e.target.value.replace(/\D/g, ""))} error={errors.gradYear} />

              <div className="sp-field">
                <span className="sp-field__label" id="goal-label">What are you preparing for?</span>
                <div className="sp-chips" role="group" aria-labelledby="goal-label" aria-describedby={errors.goal ? "goal-err" : undefined}>
                  {GOALS.map((g, i) => (
                    <Chip key={g.value} selected={values.goal === g.value} onClick={() => set("goal", g.value)}
                      data-error={i === 0 && errors.goal ? "true" : undefined}>
                      {g.label}
                    </Chip>
                  ))}
                </div>
                <FieldError id="goal-err">{errors.goal}</FieldError>
              </div>

              <Input label="First drive or exam (optional)" type="month" hint="The month is enough. We use it to size your plan."
                value={values.targetMonth} onChange={(e) => set("targetMonth", e.target.value)} />

              <Switch label="I'm happy to do a 20-minute feedback call" checked={values.openToCall}
                onChange={(v) => set("openToCall", v)} />
              <div>
                <Switch label="I am 18 or older" checked={values.isAdult} onChange={(v) => set("isAdult", v)} />
                <FieldError id="adult-err">{errors.isAdult}</FieldError>
              </div>
              <div>
                <Switch label={CONSENT_LABEL} description={CONSENT_DETAIL} checked={values.consent}
                  onChange={(v) => set("consent", v)} />
                <FieldError id="consent-err">{errors.consent}</FieldError>
              </div>

              {/* Spam trap: hidden from people and assistive tech; bots that fill every field are ignored. */}
              <div aria-hidden="true" style={{ position: "absolute", left: -10000, width: 1, height: 1, overflow: "hidden" }}>
                <label>
                  Website
                  <input tabIndex={-1} autoComplete="off" value={values.website} onChange={(e) => set("website", e.target.value)} />
                </label>
              </div>

              <p className="type-caption m-0 text-ink-muted">
                We keep your answers to plan early access and to invite you. They&apos;re stored with Supabase. Read
                the <Link href="/privacy" className="text-primary-ink">privacy notice</Link>.
              </p>
              <Button type="submit" size="lg" fullWidth iconEnd="chevron-right" loading={busy}>
                {busy ? "Joining…" : "Join early access"}
              </Button>
              <ul className="type-caption m-0 grid list-none gap-1.5 p-0 text-ink-muted">
                <li>Free during early access.</li>
                <li>A web app that works in your phone&apos;s browser. There&apos;s no app-store app yet.</li>
                <li>Ready now: day-by-day plans, short lessons, quizzes and review cards.</li>
              </ul>
            </form>
          )}
        </WebAuthLayout>
      </div>
      <SiteFooter />
    </div>
  );
}
