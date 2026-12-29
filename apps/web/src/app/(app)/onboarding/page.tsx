"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  Badge, Button, Card, Chip, CountUp, Illustration, Input, LanguageSwitcher, MinutesPicker, NoticeBanner,
  ProgressBar, SegmentedControl, StepProgress, TopBar, planDays,
} from "@/components/ds";
import { useAuth } from "@/components/providers/auth";
import { useToast } from "@/components/providers/toast";
import { Frame } from "@/components/shell/frame";
import { PreviewBanner } from "@/components/shell/preview-banner";
import {
  LEARNER_STATUS_OPTIONS,
  detectSmartContext,
  hasConfiguredProfileContext,
  inferContextFromTitle,
  parseSubjectsList,
  type LearnerProfileContext,
  type LearnerStatus,
  type SkillLevel,
} from "@/features/learning-context/memory";
import { ProfileUpdateReminder } from "@/features/learning-context/profile-update-reminder";
import { useLearningMemory } from "@/features/learning-context/use-learning-memory";
import { errorMessage } from "@/lib/api/errors";
import { qk, useDocuments, useGoals, useJob, useMe, useRoadmap } from "@/lib/api/queries";
import type { Goal, Language } from "@/lib/api/types";
import { mutations } from "@/lib/mutations";

const TITLES = ["What are you learning?", "Daily commitment", "Your plan is ready"];

function Wizard() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMe();
  const docs = useDocuments();
  const goals = useGoals();
  const { session } = useAuth();
  const { memory, profileContext, profileReady, updateProfileContext, recordTopic } = useLearningMemory(me.data);

  const isNewGoal = params.get("new") === "1";
  // "Make a study plan" from a Vault source: the roadmap is built from those notes.
  const fromDoc = params.get("doc");
  const fromDocTitle = params.get("title");
  const documentIds = fromDoc ? [fromDoc] : [];

  const [step, setStep] = useState(1);
  const [goalText, setGoalText] = useState(() => (fromDocTitle ?? "").slice(0, 200));
  const [level, setLevel] = useState<SkillLevel>("beginner");
  const [language, setLanguage] = useState<Language>("en");
  const [minutes, setMinutes] = useState(30);
  const [targetDate, setTargetDate] = useState("");
  const [goal, setGoal] = useState<Goal | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // Personalised Study Context fields (collected once during onboarding/auth and reused automatically).
  const [status, setStatus] = useState<LearnerStatus>("student");
  const [examOrCert, setExamOrCert] = useState("");
  const [targetCompany, setTargetCompany] = useState("");
  const [roleOrApprenticeship, setRoleOrApprenticeship] = useState("");
  const [learningGoals, setLearningGoals] = useState("");
  const [preferredSubjectsText, setPreferredSubjectsText] = useState("");
  const [editingContext, setEditingContext] = useState(false);
  const [hydratedContext, setHydratedContext] = useState(false);

  // Hydrate learner profile context from Persistent Learning Memory.
  // Never automatically overwrite or reset saved profile fields; only pre-fill local draft inputs when no profile is saved yet.
  useEffect(() => {
    if (hydratedContext || !profileReady) return;
    const hasSaved = hasConfiguredProfileContext(profileContext);
    if (hasSaved) {
      setStatus(profileContext.status);
      setExamOrCert(profileContext.exam_or_certification);
      setTargetCompany(profileContext.target_company);
      setRoleOrApprenticeship(profileContext.role_or_apprenticeship);
      setLearningGoals(profileContext.learning_goals);
      setPreferredSubjectsText(profileContext.preferred_subjects.join(", "));
      setLevel(profileContext.skill_level || "beginner");
      setEditingContext(false);
      setHydratedContext(true);
      return;
    }

    const inferred = inferContextFromTitle(fromDocTitle || goalText);
    const hasInferred = Object.keys(inferred).length > 0;
    if (hasInferred) {
      if (inferred.status) setStatus(inferred.status);
      if (inferred.exam_or_certification) setExamOrCert(inferred.exam_or_certification);
      if (inferred.target_company) setTargetCompany(inferred.target_company);
      if (inferred.role_or_apprenticeship) setRoleOrApprenticeship(inferred.role_or_apprenticeship);
      if (inferred.preferred_subjects?.length) setPreferredSubjectsText(inferred.preferred_subjects.join(", "));
    }
    setEditingContext(!(hasSaved || hasInferred));
    setHydratedContext(true);
  }, [hydratedContext, profileReady, profileContext, fromDocTitle, goalText]);

  // Load profile defaults (daily minutes, preferred language).
  useEffect(() => {
    if (!me.data) return;
    setMinutes(me.data.daily_minutes || 30);
    setLanguage((me.data.preferred_language as Language) || "en");
    if (me.data.learning_level) {
      setLevel(me.data.learning_level as SkillLevel);
    }
  }, [me.data]);

  const draftProfile: LearnerProfileContext = useMemo(
    () => ({
      status,
      exam_or_certification: examOrCert.trim(),
      target_company: targetCompany.trim(),
      role_or_apprenticeship: roleOrApprenticeship.trim(),
      learning_goals: learningGoals.trim(),
      preferred_subjects: parseSubjectsList(preferredSubjectsText),
      skill_level: level,
    }),
    [status, examOrCert, targetCompany, roleOrApprenticeship, learningGoals, preferredSubjectsText, level],
  );

  const smartContext = useMemo(
    () =>
      detectSmartContext({
        profile: draftProfile,
        activeGoalText: goalText,
        fromDocumentTitle: fromDocTitle,
        savedDocumentTitles: (docs.data ?? []).map((d) => d.title),
        savedGoalTitles: (goals.data ?? []).map((g) => g.title),
        frequentTopics: memory.frequentTopics,
      }),
    [draftProfile, goalText, fromDocTitle, docs.data, goals.data, memory.frequentTopics],
  );

  const hasSavedContext = hasConfiguredProfileContext(draftProfile);

  const job = useJob(jobId);
  const roadmapId = job.data?.status === "completed" ? (job.data.result?.roadmap_id as string | undefined) : undefined;
  const roadmap = useRoadmap(roadmapId);
  const jobFailed = job.data && ["failed", "dead", "cancelled"].includes(job.data.status);

  function persistLearnerContext() {
    // Before the saved profile has loaded, the fields are blank because we haven't looked, not because the learner cleared them.
    if (hydratedContext) updateProfileContext(draftProfile);
    if (goalText.trim()) {
      recordTopic(goalText.trim());
    }
  }

  async function buildPlan() {
    setBusy(true);
    setError(null);
    try {
      persistLearnerContext();
      const g =
        goal ??
        (await mutations.createGoal({
          title: goalText.trim(),
          current_level: level,
          daily_minutes: minutes,
          preferred_language: language,
          target_date: targetDate || null,
          exam_target: draftProfile.exam_or_certification || null,
          target_outcome: draftProfile.learning_goals || null,
          description: smartContext.contextBadge || null,
        }));
      setGoal(g);

      const fullName = session?.user?.user_metadata?.full_name as string | undefined;
      const roleClassLabel = [draftProfile.exam_or_certification, draftProfile.target_company, draftProfile.role_or_apprenticeship]
        .filter(Boolean)
        .join(" · ")
        .slice(0, 80);

      await mutations.updateMe({
        daily_minutes: minutes,
        preferred_language: language,
        learning_level: level,
        ...(roleClassLabel ? { class_label: roleClassLabel } : {}),
        ...(fullName && !me.data?.display_name ? { display_name: fullName.slice(0, 80) } : {}),
        ...(hydratedContext && me.data
          ? { preferences: { ...(me.data.preferences ?? {}), learning_context: draftProfile } }
          : {}),
      });
      qc.invalidateQueries({ queryKey: qk.me });

      const accepted = await mutations.generateRoadmap(g.id, smartContext.contextPrompt, documentIds);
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
      const accepted = await mutations.generateRoadmap(goal.id, smartContext.contextPrompt, documentIds);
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
        <ProfileUpdateReminder
          currentActivityTitle={fromDocTitle || goalText || null}
          onProfileUpdated={(updated) => {
            setStatus(updated.status);
            setExamOrCert(updated.exam_or_certification);
            setTargetCompany(updated.target_company);
            setRoleOrApprenticeship(updated.role_or_apprenticeship);
            setLearningGoals(updated.learning_goals);
            setPreferredSubjectsText(updated.preferred_subjects.join(", "));
            setLevel(updated.skill_level || level);
          }}
        />
        <Input
          label="Your goal"
          value={goalText}
          onChange={(e) => {
            const val = e.target.value;
            setGoalText(val);
            if (!hasConfiguredProfileContext(draftProfile)) {
              const inferred = inferContextFromTitle(val);
              if (inferred.exam_or_certification && !examOrCert) setExamOrCert(inferred.exam_or_certification);
              if (inferred.target_company && !targetCompany) setTargetCompany(inferred.target_company);
              if (inferred.role_or_apprenticeship && !roleOrApprenticeship) setRoleOrApprenticeship(inferred.role_or_apprenticeship);
            }
          }}
          placeholder={smartContext.goalPlaceholder}
          hint={smartContext.goalHint}
          maxLength={200}
        />
        {fromDoc ? (
          <NoticeBanner tone="info">
            We&apos;ll build the plan from your notes and your saved preparation profile, so lessons, notes and quizzes match your exam target.
          </NoticeBanner>
        ) : null}

        <div className="app-stack app-stack--sm">
          <div className="app-row app-row--between" style={{ flexWrap: "wrap", gap: 6 }}>
            <span className="sp-field__label">{smartContext.chipsLabel}</span>
            {smartContext.hasSavedStudyData ? (
              <Badge tone="competent" icon="sparkles">Context-aware</Badge>
            ) : null}
          </div>
          <div className="sp-chips" role="group" aria-label="Recommended topics">
            {smartContext.recommendedTopics.map((t) => (
              <Chip
                key={t}
                selected={goalText.trim().toLowerCase() === t.toLowerCase()}
                onClick={() => {
                  setGoalText(t);
                  recordTopic(t);
                }}
              >
                {t}
              </Chip>
            ))}
          </div>
        </div>

        <Card surface="outlined" padding="sm">
          <div className="app-stack app-stack--sm" style={{ minWidth: 0 }}>
            <div className="app-row app-row--between" style={{ flexWrap: "wrap", gap: 8 }}>
              <div className="app-row" style={{ gap: 8, flexWrap: "wrap" }}>
                <strong className="sp-field__label" style={{ margin: 0 }}>Personalised study context</strong>
                <Badge tone={hasSavedContext ? "mastered" : "neutral"} icon="bookmark">
                  {hasSavedContext ? "Saved in learning memory" : "Set once, reused everywhere"}
                </Badge>
              </div>
              {hasSavedContext ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    if (editingContext) persistLearnerContext();
                    setEditingContext(!editingContext);
                  }}
                >
                  {editingContext ? "Done" : "Edit context"}
                </Button>
              ) : null}
            </div>

            {!hydratedContext ? (
              <p className="app-caption app-muted app-p" role="status" style={{ margin: 0 }}>
                {me.isError
                  ? "We couldn't load your study profile, so we'll leave it as it is. You can still make a plan."
                  : "Loading your study profile…"}
              </p>
            ) : !editingContext && hasSavedContext ? (
              <div className="app-stack app-stack--sm">
                <p className="app-p" style={{ margin: 0, fontWeight: 600 }}>
                  {LEARNER_STATUS_OPTIONS.find((o) => o.value === status)?.label ?? "Learner"}
                  {smartContext.contextBadge ? ` · ${smartContext.contextBadge}` : ""}
                </p>
                {draftProfile.preferred_subjects.length > 0 ? (
                  <p className="app-caption app-muted app-p" style={{ margin: 0 }}>
                    Preferred subjects: {draftProfile.preferred_subjects.join(", ")}
                  </p>
                ) : null}
                <p className="app-caption app-muted app-p" style={{ margin: 0 }}>
                  Used automatically when generating notes, quizzes, flashcards, practice questions and study plans.
                </p>
              </div>
            ) : (
              <div className="app-stack app-stack--sm" style={{ minWidth: 0 }}>
                <p className="app-caption app-muted app-p" style={{ margin: 0 }}>
                  Tell us once what you&apos;re preparing for. StudyPilot stores this in your learning memory and uses it automatically on every study request.
                </p>
                <div className="app-stack app-stack--sm">
                  <span className="sp-field__label">Current status</span>
                  <div className="sp-chips" role="group" aria-label="Current status">
                    {LEARNER_STATUS_OPTIONS.map((opt) => (
                      <Chip
                        key={opt.value}
                        selected={status === opt.value}
                        onClick={() => setStatus(opt.value)}
                      >
                        {opt.label}
                      </Chip>
                    ))}
                  </div>
                </div>
                <Input
                  label="Exam or certification"
                  value={examOrCert}
                  onChange={(e) => setExamOrCert(e.target.value)}
                  placeholder="e.g. IELTS, or semester exams"
                  maxLength={160}
                />
                <Input
                  label="Target company"
                  value={targetCompany}
                  onChange={(e) => setTargetCompany(e.target.value)}
                  placeholder="e.g. a company you want to join"
                  maxLength={160}
                />
                <Input
                  label="Role or apprenticeship type"
                  value={roleOrApprenticeship}
                  onChange={(e) => setRoleOrApprenticeship(e.target.value)}
                  placeholder="e.g. Data analyst, or trade apprentice"
                  maxLength={160}
                />
                <Input
                  label="Learning goals"
                  value={learningGoals}
                  onChange={(e) => setLearningGoals(e.target.value)}
                  placeholder="e.g. Write small programs on my own"
                  maxLength={400}
                />
                <Input
                  label="Preferred subjects / topics"
                  value={preferredSubjectsText}
                  onChange={(e) => setPreferredSubjectsText(e.target.value)}
                  placeholder="e.g. Python, Statistics, English writing"
                  hint="Comma-separated topics prioritised in your recommendations"
                  maxLength={300}
                />
              </div>
            )}
          </div>
        </Card>

        <div className="app-stack app-stack--sm">
          <span className="sp-field__label">Where are you starting?</span>
          <SegmentedControl
            label="Current level"
            fullWidth
            value={level}
            onChange={(v) => setLevel(v as SkillLevel)}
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
        {smartContext.contextBadge ? (
          <NoticeBanner tone="info" title="Personalised study context ready">
            Your plan, notes and quizzes will be tailored for <strong>{smartContext.contextBadge}</strong>.
          </NoticeBanner>
        ) : null}
      </>
    ) : (
      <>
        <div style={{ display: "grid", placeItems: "center", padding: "8px 0" }}>
          <Illustration name="plane" size={150} animated float />
        </div>
        <Card surface="outlined">
          <p className="app-caption app-muted app-p" style={{ fontWeight: 600 }}>Goal</p>
          <p className="app-p" style={{ margin: "2px 0 6px", fontWeight: 600 }}>{goal?.title ?? goalText}</p>
          {smartContext.contextBadge ? (
            <p className="app-caption app-muted app-p" style={{ margin: "0 0 12px" }}>
              Tailored for {smartContext.contextBadge}
            </p>
          ) : null}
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
        title={isNewGoal ? "New goal" : "Get started"}
        onBack={step === 2 ? () => setStep(1) : step === 1 && isNewGoal ? () => router.back() : undefined}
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
          <Button
            size="lg"
            fullWidth
            iconEnd="chevron-right"
            disabled={!canContinue}
            onClick={() => {
              persistLearnerContext();
              setStep(2);
            }}
          >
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
