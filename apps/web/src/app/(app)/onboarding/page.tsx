"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  Button, Card, Chip, Icon, Illustration, Input, LanguageSwitcher, MinutesPicker, NoticeBanner,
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
  parseSubjectsList,
  type LearnerProfileContext,
  type LearnerStatus,
  type SkillLevel,
} from "@/features/learning-context/memory";
import { useLearningMemory } from "@/features/learning-context/use-learning-memory";
import { errorMessage } from "@/lib/api/errors";
import { qk, useDocuments, useJob, useMe, useRoadmap } from "@/lib/api/queries";
import type { Goal, Language } from "@/lib/api/types";
import { plural } from "@/lib/format";
import { mutations } from "@/lib/mutations";

const TITLES = ["What are you learning?", "Daily commitment", "Your plan is ready"];

function Wizard() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMe();
  const docs = useDocuments();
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
  const [moreOpen, setMoreOpen] = useState(false);
  const [hydratedContext, setHydratedContext] = useState(false);

  // What the fields held when they were filled in, and every field the learner has changed since.
  const filledIn = useRef<LearnerProfileContext | null>(null);
  const edited = useRef(new Set<keyof LearnerProfileContext>());
  const earlySave = useRef<Promise<void>>(Promise.resolve());

  // Hydrate learner profile context from Persistent Learning Memory.
  // Never automatically overwrite or reset saved profile fields; only pre-fill local draft inputs when no profile is saved yet.
  useEffect(() => {
    if (hydratedContext || !profileReady) return;
    filledIn.current = profileContext;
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

    setEditingContext(true);
    setHydratedContext(true);
  }, [hydratedContext, profileReady, profileContext]);

  // Load profile defaults (daily minutes, preferred language) once: a later refresh must not undo the learner's picks.
  const defaultsLoaded = useRef(false);
  useEffect(() => {
    if (!me.data || defaultsLoaded.current) return;
    defaultsLoaded.current = true;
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
        fromDocumentTitle: fromDocTitle,
        savedDocumentTitles: (docs.data ?? []).map((d) => d.title),
        frequentTopics: memory.frequentTopics,
      }),
    [draftProfile, fromDocTitle, docs.data, memory.frequentTopics],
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

  /** Only the learner's own edits: this browser may hold an older profile than the account does. */
  function profileEdits(): Partial<LearnerProfileContext> {
    const before = filledIn.current;
    if (!before || !me.data) return {};
    for (const key of ["status", "exam_or_certification", "target_company", "role_or_apprenticeship", "learning_goals", "preferred_subjects"] as const) {
      if (String(draftProfile[key]) !== String(before[key])) edited.current.add(key);
    }
    if (level !== (me.data.learning_level || before.skill_level)) edited.current.add("skill_level");
    return Object.fromEntries([...edited.current].map((key) => [key, draftProfile[key]]));
  }

  /** Continue saves the edits to the account too, so they count even if the learner leaves before making a plan. */
  function continueToMinutes() {
    persistLearnerContext();
    setStep(2);
    const edits = profileEdits();
    if (!me.data || Object.keys(edits).length === 0) return;
    const { preferences } = me.data;
    const update = {
      ...(edits.skill_level ? { learning_level: edits.skill_level } : {}),
      preferences: { ...(preferences ?? {}), learning_context: { ...(preferences?.learning_context ?? {}), ...edits } },
    };
    // One at a time, so an older save can't land on top of a newer one.
    earlySave.current = earlySave.current.then(async () => {
      try {
        qc.setQueryData(qk.me, await mutations.updateMe(update));
      } catch (e) {
        // The learner can carry on, because making the plan saves it again.
        toast({ tone: "error", message: `Your study profile isn't saved to your account yet. ${errorMessage(e)}` });
      }
    });
  }

  async function buildPlan() {
    setBusy(true);
    setError(null);
    try {
      await earlySave.current;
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
          placeholder={smartContext.goalPlaceholder}
          hint={smartContext.goalHint}
          maxLength={200}
        />
        {fromDoc ? (
          <NoticeBanner tone="info">
            We&apos;ll build the plan from your notes{hasSavedContext ? " and your study profile" : ""}, so lessons and quizzes match what you&apos;re studying.
          </NoticeBanner>
        ) : null}

        <div className="app-stack app-stack--sm">
          <span className="sp-field__label">{smartContext.chipsLabel}</span>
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
        {!hydratedContext ? (
          <p className="app-caption app-muted app-p" role="status">
            {me.isError
              ? "We couldn't load your study profile, so we'll leave it as it is. You can still make a plan."
              : "Loading your study profile…"}
          </p>
        ) : !editingContext && hasSavedContext ? (
          <Card surface="outlined" padding="sm">
            <div className="app-row app-row--between" style={{ alignItems: "flex-start" }}>
              <div className="app-stack" style={{ gap: 4, minWidth: 0 }}>
                <span className="sp-field__label">Your study profile</span>
                <p className="app-p">
                  {[LEARNER_STATUS_OPTIONS.find((o) => o.value === status)?.label ?? "Learner", smartContext.contextBadge].filter(Boolean).join(" · ")}
                </p>
                {draftProfile.preferred_subjects.length > 0 ? (
                  <p className="app-caption app-muted app-p">{draftProfile.preferred_subjects.join(", ")}</p>
                ) : null}
              </div>
              <Button size="sm" variant="ghost" onClick={() => { setEditingContext(true); setMoreOpen(true); }}>Edit</Button>
            </div>
          </Card>
        ) : (
          <>
            <Input
              label="Exam or certification (optional)"
              value={examOrCert}
              onChange={(e) => setExamOrCert(e.target.value)}
              placeholder="e.g. IELTS, or semester exams"
              hint="Lessons and quizzes are written for it"
              maxLength={160}
            />
            <details className="app-more" open={moreOpen} onToggle={(e) => setMoreOpen(e.currentTarget.open)}>
              <summary>
                <Icon name="chevron-right" size={18} />
                More about you (optional)
              </summary>
              <div className="app-stack">
                <div className="app-stack app-stack--sm">
                  <span className="sp-field__label">Current status</span>
                  <div className="sp-chips" role="group" aria-label="Current status">
                    {LEARNER_STATUS_OPTIONS.map((opt) => (
                      <Chip key={opt.value} selected={status === opt.value} onClick={() => setStatus(opt.value)}>
                        {opt.label}
                      </Chip>
                    ))}
                  </div>
                </div>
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
                  label="Preferred subjects or topics"
                  value={preferredSubjectsText}
                  onChange={(e) => setPreferredSubjectsText(e.target.value)}
                  placeholder="e.g. Python, Statistics, English writing"
                  hint="Separate topics with commas. These come first in your suggestions"
                  maxLength={300}
                />
              </div>
            </details>
          </>
        )}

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
          <NoticeBanner tone="info" title="Written for you">
            Your plan, notes and quizzes will be written for <strong>{smartContext.contextBadge}</strong>.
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
              Written for {smartContext.contextBadge}
            </p>
          ) : null}
          <div className="app-grid-2">
            <div>
              <p className="sp-display app-hero-number">
                {plural(goal?.plan_days ?? days, "day")}
              </p>
              <span className="app-caption app-muted">Plan length</span>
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
      {/* The question below is the title; the bar only holds the way back. */}
      {isNewGoal && step === 1 ? <TopBar onBack={() => router.back()} /> : null}
      <div className="app-steps">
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
            onClick={continueToMinutes}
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
