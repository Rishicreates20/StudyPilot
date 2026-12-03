"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  Button, Card, Chip, CountUp, IconButton, Illustration, Input, LanguageSwitcher, MinutesPicker, NoticeBanner,
  ProgressBar, SegmentedControl, StepProgress, TopBar, planDays,
} from "@/components/ds";
import { useAuth } from "@/components/providers/auth";
import { useToast } from "@/components/providers/toast";
import { Frame } from "@/components/shell/frame";
import { PreviewBanner } from "@/components/shell/preview-banner";
import { errorMessage } from "@/lib/api/errors";
import { useJob, useMe, useRoadmap } from "@/lib/api/queries";
import type { Goal, Language } from "@/lib/api/types";
import { mutations } from "@/lib/mutations";

const TOPICS = ["Algebra", "Geometry", "Physics", "Python", "English grammar", "Chemistry"];
const TITLES = ["What are you learning?", "Daily commitment", "Your plan is ready"];
type Level = "beginner" | "intermediate" | "advanced";

function Wizard() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMe();
  const { session } = useAuth();
  const isNewGoal = params.get("new") === "1";
  // "Make a study plan" from a Vault source: the roadmap is built from those notes.
  const fromDoc = params.get("doc");
  const documentIds = fromDoc ? [fromDoc] : [];

  const [step, setStep] = useState(1);
  const [goalText, setGoalText] = useState(() => (params.get("title") ?? "").slice(0, 200));
  const [level, setLevel] = useState<Level>("beginner");
  const [language, setLanguage] = useState<Language>("en");
  const [minutes, setMinutes] = useState(30);
  const [targetDate, setTargetDate] = useState("");
  const [goal, setGoal] = useState<Goal | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // New learners start from their profile defaults (English, 30 minutes).
  useEffect(() => {
    if (!me.data) return;
    setMinutes(me.data.daily_minutes || 30);
    setLanguage((me.data.preferred_language as Language) || "en");
  }, [me.data]);

  const job = useJob(jobId);
  const roadmapId = job.data?.status === "completed" ? (job.data.result?.roadmap_id as string | undefined) : undefined;
  const roadmap = useRoadmap(roadmapId);
  const jobFailed = job.data && ["failed", "dead", "cancelled"].includes(job.data.status);

  async function buildPlan() {
    setBusy(true);
    setError(null);
    try {
      const g =
        goal ??
        (await mutations.createGoal({
          title: goalText.trim(),
          current_level: level,
          daily_minutes: minutes,
          preferred_language: language,
          target_date: targetDate || null,
        }));
      setGoal(g);
      if (!isNewGoal) {
        // Carry the name given at sign-up (or by Google) into the profile.
        const fullName = session?.user?.user_metadata?.full_name as string | undefined;
        await mutations.updateMe({
          daily_minutes: minutes,
          preferred_language: language,
          ...(fullName && !me.data?.display_name ? { display_name: fullName.slice(0, 80) } : {}),
        });
      }
      const accepted = await mutations.generateRoadmap(g.id, undefined, documentIds);
      setJobId(accepted.job_id);
      setStep(3);
      qc.invalidateQueries({ queryKey: ["goals"] });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  async function retry() {
    if (!goal) return buildPlan();
    setError(null);
    try {
      const accepted = await mutations.generateRoadmap(goal.id, undefined, documentIds);
      setJobId(accepted.job_id);
    } catch (e) {
      setError(e);
    }
  }

  async function start() {
    if (!roadmap.data) return;
    setBusy(true);
    try {
      await mutations.activateRoadmap(roadmap.data.id);
      if (!isNewGoal) await mutations.updateMe({ onboarding_completed: true });
      qc.invalidateQueries();
      const first = roadmap.data.modules[0]?.topics[0];
      router.replace(first ? `/learn/${first.id}` : `/roadmap?goal=${roadmap.data.goal_id}`);
    } catch (e) {
      toast({ tone: "error", message: errorMessage(e) });
      setBusy(false);
    }
  }

  const days = planDays(minutes);
  const topicCount = roadmap.data?.modules.reduce((n, m) => n + m.topics.length, 0) ?? 0;

  const body =
    step === 1 ? (
      <>
        <Input
          label="Your goal"
          value={goalText}
          onChange={(e) => setGoalText(e.target.value)}
          placeholder="e.g. Algebra for my board exams"
          hint="A subject, an exam or a skill"
          maxLength={200}
        />
        {fromDoc ? (
          <NoticeBanner tone="info">We&apos;ll build the plan from your notes, so lessons and quizzes follow what you uploaded.</NoticeBanner>
        ) : null}
        <div className="sp-chips" role="group" aria-label="Popular topics">
          {TOPICS.map((t) => (
            <Chip key={t} selected={goalText.startsWith(t)} onClick={() => setGoalText(t)}>
              {t}
            </Chip>
          ))}
        </div>
        <div className="app-stack app-stack--sm">
          <span className="sp-field__label">Where are you starting?</span>
          <SegmentedControl
            label="Current level"
            fullWidth
            value={level}
            onChange={(v) => setLevel(v as Level)}
            options={[
              { value: "beginner", label: "New to it" },
              { value: "intermediate", label: "Some basics" },
              { value: "advanced", label: "Confident" },
            ]}
          />
        </div>
        <div className="app-stack app-stack--sm">
          <span className="sp-field__label">Language</span>
          <LanguageSwitcher fullWidth value={language} onChange={(c) => setLanguage(c as Language)} />
        </div>
      </>
    ) : step === 2 ? (
      <>
        <p className="app-p app-muted">How long can you study on a normal day? You can change this any time.</p>
        <MinutesPicker value={minutes} onChange={setMinutes} />
        <Input label="Exam or target date (optional)" type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} hint="We'll pace the plan to finish before it" />
      </>
    ) : (
      <>
        <div style={{ display: "grid", placeItems: "center", padding: "8px 0" }}>
          <Illustration name="plane" size={150} animated float />
        </div>
        <Card surface="outlined">
          <p className="app-caption app-muted app-p" style={{ fontWeight: 700 }}>Goal</p>
          <p className="app-p" style={{ margin: "2px 0 12px", fontWeight: 700 }}>{goal?.title ?? goalText}</p>
          <div className="app-grid-2">
            <div>
              <p className="sp-display app-hero-number">
                <CountUp value={goal?.plan_days ?? days} /> days
              </p>
              <span className="app-caption app-muted">Stated plan length</span>
            </div>
            <div>
              <p className="sp-display app-hero-number">{minutes} min</p>
              <span className="app-caption app-muted">Each day</span>
            </div>
          </div>
        </Card>
        {jobFailed ? (
          <NoticeBanner tone="error" title="We couldn't build your roadmap">
            {job.data?.error_message ?? "Something went wrong while planning."} Try again in a moment.
          </NoticeBanner>
        ) : roadmap.data ? (
          <NoticeBanner tone="success" title={roadmap.data.title}>
            {roadmap.data.modules.length} modules and {topicCount} topics, about {Math.round(roadmap.data.total_minutes / 60)} hours in total.
          </NoticeBanner>
        ) : (
          <Card surface="outlined" padding="sm">
            <ProgressBar value={job.data?.progress ?? 5} label={job.data?.stage ? `Planning: ${job.data.stage.replace(/_/g, " ")}` : "Planning your roadmap…"} />
          </Card>
        )}
      </>
    );

  const canContinue = step === 1 ? goalText.trim().length >= 2 : true;

  return (
    <Frame>
      <TopBar
        onBack={step === 2 ? () => setStep(1) : undefined}
        leading={step === 1 && isNewGoal ? <IconButton icon="x" label="Close" onClick={() => router.back()} /> : null}
        actions={<span className="metric app-muted">{step} / 3</span>}
      />
      <div style={{ padding: "0 16px" }}>
        <StepProgress steps={3} current={step} label={`Step ${step} of 3`} />
      </div>
      <main key={step} className="app-main sp-enter" style={{ paddingTop: 20 }}>
        {step === 1 && !isNewGoal ? <PreviewBanner /> : null}
        <h1 className="sp-display app-h1">{isNewGoal && step === 1 ? "What's your next goal?" : TITLES[step - 1]}</h1>
        {error ? <NoticeBanner tone="error">{errorMessage(error)}</NoticeBanner> : null}
        {body}
      </main>
      <div className="app-thumb" style={{ display: "flex" }}>
        {step === 2 ? (
          <Button variant="secondary" size="lg" icon="chevron-left" onClick={() => setStep(1)}>
            Back
          </Button>
        ) : null}
        {step === 1 ? (
          <Button size="lg" fullWidth iconEnd="chevron-right" disabled={!canContinue} onClick={() => setStep(2)}>
            Continue
          </Button>
        ) : step === 2 ? (
          <Button size="lg" fullWidth iconEnd="chevron-right" loading={busy} onClick={buildPlan}>
            {busy ? "Building your plan…" : "Build my plan"}
          </Button>
        ) : jobFailed ? (
          <Button size="lg" fullWidth icon="refresh-cw" onClick={retry}>
            Try again
          </Button>
        ) : (
          <div className="app-stack app-stack--sm" style={{ width: "100%" }}>
            <Button size="lg" fullWidth iconEnd="chevron-right" disabled={!roadmap.data} loading={busy || (!roadmap.data && !jobFailed)} onClick={start}>
              {roadmap.data ? "Start day 1" : "Generating…"}
            </Button>
            {roadmap.data ? (
              <Button variant="ghost" fullWidth onClick={() => router.replace(`/roadmap?goal=${roadmap.data!.goal_id}`)}>
                Review the plan first
              </Button>
            ) : null}
          </div>
        )}
      </div>
    </Frame>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense>
      <Wizard />
    </Suspense>
  );
}
