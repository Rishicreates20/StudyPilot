"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Badge, Button, Card, Chip, Footer, Illustration, Input, LanguageSwitcher, NoticeBanner, ProfileCard, ProgressBar, SaveBar, SegmentedControl,
  Switch, ThemeSwitcher, TopBar, TopicRow,
} from "@/components/ds";
import type { IllustrationName, ThemeMode } from "@/components/ds";
import { useAuth } from "@/components/providers/auth";
import { useToast } from "@/components/providers/toast";
import { Frame, Nav } from "@/components/shell/frame";
import { AppSheet } from "@/components/shell/sheet";
import { ErrorNotice, ScreenSkeleton } from "@/components/shell/states";
import { ExportButton } from "@/features/export-button";
import {
  LEARNER_STATUS_OPTIONS,
  defaultLearnerProfile,
  forgetLearningMemory,
  hasConfiguredProfileContext,
  parseSubjectsList,
  type LearnerProfileContext,
  type LearnerStatus,
} from "@/features/learning-context/memory";
import { ProfileUpdateReminder } from "@/features/learning-context/profile-update-reminder";
import { useLearningMemory } from "@/features/learning-context/use-learning-memory";
import { askReplay } from "@/features/tour/seen";
import { errorMessage } from "@/lib/api/errors";
import { qk, useExports, useMe, useOverview, useUsage } from "@/lib/api/queries";
import { allowanceLabel, allowanceLeft, resetLabel } from "@/lib/limits";
import type { Profile, ProfileUpdate, StudyPreferences } from "@/lib/api/types";
import { LANGUAGE_LABELS, minutesLabel, plural, relativeTime } from "@/lib/format";
import { isDemo } from "@/lib/env";
import { mutations } from "@/lib/mutations";
import { useLowData } from "@/lib/low-data";

const AVATARS: IllustrationName[] = ["student", "mentor", "book", "plane", "trophy", "bulb", "target"];
type Level = "beginner" | "intermediate" | "advanced";

export default function ProfilePage() {
  const router = useRouter();
  const me = useMe();
  return (
    <Frame>
      <TopBar title="Profile" onBack={() => router.push("/today")} backLabel="Back to Today" />
      <main className="app-main">
        {me.isPending ? <ScreenSkeleton /> : me.error ? <ErrorNotice error={me.error} onRetry={() => me.refetch()} /> : <ProfileBody profile={me.data} />}
      </main>
      <Nav />
    </Frame>
  );
}

function ProfileBody({ profile }: { profile: Profile }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const { signOut, isPreview, session } = useAuth();
  const overview = useOverview();
  const exportsList = useExports(true);
  const usage = useUsage();
  const lowData = useLowData();
  const {
    memory,
    profileContext,
    updateProfileContext,
    resetProfileFieldsWithConfirmation,
    clearCache,
  } = useLearningMemory(profile);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmProfileReset, setConfirmProfileReset] = useState(false);

  const serverCtx = profile.preferences?.learning_context;

  // "Your details" and "Personalised study context" form, saved with the SaveBar.
  const initial = {
    display_name: profile.display_name ?? (session?.user?.user_metadata?.full_name as string | undefined)?.slice(0, 80) ?? "",
    class_label: profile.class_label ?? "",
    daily_minutes: String(profile.daily_minutes),
    learning_level: (profile.learning_level as Level) ?? "beginner",
    status: (serverCtx?.status ?? profileContext.status ?? "student") as LearnerStatus,
    exam_or_certification: serverCtx?.exam_or_certification ?? profileContext.exam_or_certification ?? "",
    target_company: serverCtx?.target_company ?? profileContext.target_company ?? "",
    role_or_apprenticeship: serverCtx?.role_or_apprenticeship ?? profileContext.role_or_apprenticeship ?? "",
    learning_goals: serverCtx?.learning_goals ?? profileContext.learning_goals ?? "",
    preferred_subjects: (serverCtx?.preferred_subjects?.length ? serverCtx.preferred_subjects : profileContext.preferred_subjects).join(", "),
  };
  const [form, setForm] = useState(initial);
  const [dirtyFields, setDirtyFields] = useState<Set<keyof typeof initial>>(new Set());
  const [saveState, setSaveState] = useState<"idle" | "dirty" | "saving" | "saved" | "error">("idle");
  const [minutesError, setMinutesError] = useState<string>();
  const edit = (patch: Partial<typeof form>) => {
    setForm((f) => ({ ...f, ...patch }));
    setDirtyFields((prev) => {
      const next = new Set(prev);
      for (const k of Object.keys(patch) as (keyof typeof initial)[]) {
        next.add(k);
      }
      return next;
    });
    setSaveState("dirty");
  };
  useEffect(() => {
    if (saveState !== "saved") return;
    const t = setTimeout(() => setSaveState("idle"), 1800);
    return () => clearTimeout(t);
  }, [saveState]);

  const patch = useMutation({
    mutationFn: (body: ProfileUpdate) => mutations.updateMe(body),
    onSuccess: (p) => qc.setQueryData(qk.me, p),
  });

  async function saveDetails() {
    const minutes = Number(form.daily_minutes);
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 600) {
      setMinutesError("Enter a whole number of minutes between 5 and 600.");
      return;
    }
    setMinutesError(undefined);
    setSaveState("saving");

    // Rule 5: Only update fields explicitly modified by the user.
    const explicitContextPatch: Partial<LearnerProfileContext> = {};
    if (dirtyFields.has("status")) explicitContextPatch.status = form.status;
    if (dirtyFields.has("exam_or_certification")) {
      explicitContextPatch.exam_or_certification = form.exam_or_certification.trim();
    }
    if (dirtyFields.has("target_company")) {
      explicitContextPatch.target_company = form.target_company.trim();
    }
    if (dirtyFields.has("role_or_apprenticeship")) {
      explicitContextPatch.role_or_apprenticeship = form.role_or_apprenticeship.trim();
    }
    if (dirtyFields.has("learning_goals")) {
      explicitContextPatch.learning_goals = form.learning_goals.trim();
    }
    if (dirtyFields.has("preferred_subjects")) {
      explicitContextPatch.preferred_subjects = parseSubjectsList(form.preferred_subjects);
    }
    if (dirtyFields.has("learning_level")) {
      explicitContextPatch.skill_level = form.learning_level;
    }

    try {
      const updatedMem = updateProfileContext(explicitContextPatch);
      const mergedContext = updatedMem.profile;

      const updatePayload: ProfileUpdate = {
        preferences: {
          ...(profile.preferences ?? {}),
          learning_context: mergedContext,
        },
      };
      if (dirtyFields.has("display_name")) {
        updatePayload.display_name = form.display_name.trim() || null;
      }
      if (dirtyFields.has("class_label")) {
        updatePayload.class_label = form.class_label.trim() || null;
      } else if (
        dirtyFields.has("exam_or_certification") ||
        dirtyFields.has("target_company") ||
        dirtyFields.has("role_or_apprenticeship")
      ) {
        updatePayload.class_label =
          [mergedContext.exam_or_certification, mergedContext.target_company, mergedContext.role_or_apprenticeship]
            .filter(Boolean)
            .join(" · ")
            .slice(0, 80) || null;
      }
      if (dirtyFields.has("daily_minutes")) {
        updatePayload.daily_minutes = minutes;
      }
      if (dirtyFields.has("learning_level")) {
        updatePayload.learning_level = form.learning_level;
      }

      await patch.mutateAsync(updatePayload);
      qc.invalidateQueries({ queryKey: ["recommendations"] });
      setDirtyFields(new Set());
      setSaveState("saved");
    } catch (e) {
      setSaveState("error");
      toast({ tone: "error", message: errorMessage(e) });
    }
  }

  async function handleConfirmedProfileReset() {
    try {
      const nextMem = resetProfileFieldsWithConfirmation(true);
      const resetCtx = defaultLearnerProfile();
      setForm((f) => ({
        ...f,
        status: resetCtx.status,
        exam_or_certification: "",
        target_company: "",
        role_or_apprenticeship: "",
        learning_goals: "",
        preferred_subjects: "",
      }));
      setDirtyFields(new Set());
      setConfirmProfileReset(false);
      await patch.mutateAsync({
        preferences: {
          ...(profile.preferences ?? {}),
          learning_context: nextMem.profile,
        },
      });
      toast("Study profile fields reset — all your notes, quizzes, flashcards and progress are safe");
    } catch (e) {
      toast({ tone: "error", message: errorMessage(e) });
    }
  }

  /** Single switches and pickers save at once and confirm with a toast. */
  async function saveNow(body: ProfileUpdate, message: string) {
    try {
      await patch.mutateAsync(body);
      toast(message);
    } catch (e) {
      toast({ tone: "error", message: errorMessage(e) });
    }
  }
  const prefs = profile.preferences ?? {};
  const setPref = (p: Partial<StudyPreferences>, message: string) => saveNow({ preferences: { ...prefs, ...p } }, message);

  const deleteAccount = useMutation({
    mutationFn: () => mutations.deleteMe(),
    onSuccess: async () => {
      forgetLearningMemory();
      await signOut();
      router.replace("/sign-in");
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });

  const o = overview.data;
  const name = profile.display_name || session?.user?.user_metadata?.full_name || (isPreview ? "Guest learner" : profile.email?.split("@")[0] || "Learner");
  const details: [string, string][] = [
    ["Daily time", minutesLabel(profile.daily_minutes)],
    ["Language", LANGUAGE_LABELS[profile.preferred_language] ?? profile.preferred_language],
    ["Joined", new Date(profile.created_at).toLocaleDateString("en-IN", { month: "short", year: "numeric" })],
  ];
  if (profile.class_label) details.unshift(["Class", profile.class_label]);

  const cachedItemsCount = Object.keys(memory.contentCache).length;
  const hasProfileFields = hasConfiguredProfileContext(profileContext);

  const group = (title: string, body: React.ReactNode, i: number) => (
    <section className="sp-enter app-stack app-stack--sm" style={{ ["--i" as string]: i }}>
      <h2 className="sp-display app-h2">{title}</h2>
      <Card surface="outlined">{body}</Card>
    </section>
  );

  return (
    <>
      {isPreview ? (
        <NoticeBanner tone="info" title="Preview mode" icon="cloud-off">
          <div className="app-stack app-stack--sm">
            <span>Create an account to keep this progress and use it on other devices.</span>
            <div>
              <Button size="sm" onClick={() => router.push("/sign-in?mode=signup")}>Create account</Button>
            </div>
          </div>
        </NoticeBanner>
      ) : null}
      <ProfileUpdateReminder
        onProfileUpdated={(updated) => {
          setForm((f) => ({
            ...f,
            status: updated.status,
            exam_or_certification: updated.exam_or_certification,
            target_company: updated.target_company,
            role_or_apprenticeship: updated.role_or_apprenticeship,
            learning_goals: updated.learning_goals,
            preferred_subjects: updated.preferred_subjects.join(", "),
            learning_level: (updated.skill_level as Level) || f.learning_level,
          }));
        }}
      />
      <div className="sp-enter">
        <ProfileCard
          onEditPhoto={() => setAvatarOpen(true)}
          user={{
            name,
            email: profile.email ?? undefined,
            avatar: (profile.avatar as IllustrationName) ?? "student",
            role: profile.class_label ?? undefined,
            plan: profile.plan_tier === "free" ? "Free" : profile.plan_tier,
            synced: !isPreview,
            details,
            stats: o && o.has_data ? [[o.lessons_completed, "Lessons done"], [o.streak_days, "Day streak"], [o.cards_reviewed_7d, "Cards this week"]] : undefined,
          }}
        />
      </div>

      {group(
        "Your details",
        <div className="app-stack">
          <Input label="Name" value={form.display_name} onChange={(e) => edit({ display_name: e.target.value })} autoComplete="name" maxLength={80} />
          <Input label="Email" type="email" icon="mail" value={profile.email ?? ""} readOnly hint={isPreview ? "Add an email by creating an account" : "Used to sign in"} />
          <Input label="Class or course" value={form.class_label} onChange={(e) => edit({ class_label: e.target.value })} placeholder="e.g. B.Tech CSE, year 3" hint="Studying computer science, IT or another coding course? Say so here and Today suggests coding practice." maxLength={80} />
          <Input
            label="Minutes a day"
            type="number"
            inputMode="numeric"
            min={5}
            max={600}
            value={form.daily_minutes}
            onChange={(e) => edit({ daily_minutes: e.target.value })}
            hint="Sets the length of each roadmap day for new goals"
            error={minutesError}
            aria-invalid={!!minutesError}
          />
          <div className="app-stack app-stack--sm">
            <span className="sp-field__label">Skill level</span>
            <SegmentedControl
              label="Level"
              fullWidth
              value={form.learning_level}
              onChange={(v) => edit({ learning_level: v as Level })}
              options={[
                { value: "beginner", label: "Beginner" },
                { value: "intermediate", label: "Intermediate" },
                { value: "advanced", label: "Advanced" },
              ]}
            />
          </div>
        </div>,
        1,
      )}

      {group(
        "Personalised study context",
        <div className="app-stack">
          <p className="app-caption app-muted app-p" style={{ margin: 0 }}>
            We use this when we write your notes, quizzes, flashcards and plans. Changing it keeps everything you&apos;ve already made.
          </p>
          <div className="app-stack app-stack--sm">
            <span className="sp-field__label">Current status</span>
            <SegmentedControl
              label="Current status"
              fullWidth
              value={form.status}
              onChange={(v) => edit({ status: v as LearnerStatus })}
              options={LEARNER_STATUS_OPTIONS}
            />
          </div>
          <Input
            label="Exam or certification being prepared for"
            value={form.exam_or_certification}
            onChange={(e) => edit({ exam_or_certification: e.target.value })}
            placeholder="e.g. IELTS, or semester exams"
            maxLength={160}
          />
          <Input
            label="Target company or organisation"
            value={form.target_company}
            onChange={(e) => edit({ target_company: e.target.value })}
            placeholder="e.g. a company you want to join"
            maxLength={160}
          />
          <Input
            label="Training programme or apprenticeship"
            value={form.role_or_apprenticeship}
            onChange={(e) => edit({ role_or_apprenticeship: e.target.value })}
            placeholder="e.g. Data analyst, or trade apprentice"
            maxLength={160}
          />
          <Input
            label="Learning goals"
            value={form.learning_goals}
            onChange={(e) => edit({ learning_goals: e.target.value })}
            placeholder="e.g. Write small programs on my own"
            maxLength={400}
          />
          <Input
            label="Interests & preferred subjects"
            value={form.preferred_subjects}
            onChange={(e) => edit({ preferred_subjects: e.target.value })}
            placeholder="e.g. Python, Statistics, English writing"
            hint="Comma-separated topics prioritised across recommendations"
            maxLength={300}
          />
          {hasProfileFields ? (
            <div style={{ paddingTop: 4 }}>
              {confirmProfileReset ? (
                <NoticeBanner tone="error" title="Reset study profile fields?">
                  <div className="app-stack app-stack--sm">
                    <span>
                      This clears only your current exam, company and apprenticeship target fields and archives them in your profile history. Your notes, quizzes, flashcards, streaks and learning progress will not be deleted.
                    </span>
                    <div className="app-row" style={{ gap: 8, flexWrap: "wrap" }}>
                      <Button size="sm" variant="danger" onClick={handleConfirmedProfileReset}>
                        Confirm profile reset
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmProfileReset(false)}>
                        Keep current profile
                      </Button>
                    </div>
                  </div>
                </NoticeBanner>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setConfirmProfileReset(true)}>
                  Reset study profile fields…
                </Button>
              )}
            </div>
          ) : null}
        </div>,
        2,
      )}

      {group(
        "Persistent learning memory",
        <div className="app-stack app-stack--sm">
          <div className="app-row app-row--between" style={{ flexWrap: "wrap", gap: 8 }}>
            <span className="app-p" style={{ margin: 0, fontWeight: 600 }}>Context reuse &amp; API efficiency</span>
            <Badge tone="mastered" icon="sparkles">
              {`${memory.stats.apiCallsSaved} API ${memory.stats.apiCallsSaved === 1 ? "call" : "calls"} saved`}
            </Badge>
          </div>
          <p className="app-caption app-muted app-p" style={{ margin: 0 }}>
            StudyPilot stores your preparation target, saved note summaries, study progress and frequently selected topics in persistent memory. Existing generated content is reused automatically unless you explicitly request new material.
          </p>
          <div className="app-grid-2">
            <div>
              <p className="sp-display app-hero-number">{cachedItemsCount}</p>
              <span className="app-caption app-muted">Cached study items</span>
            </div>
            <div>
              <p className="sp-display app-hero-number">{memory.savedNotes.length}</p>
              <span className="app-caption app-muted">Saved note contexts</span>
            </div>
          </div>
          {memory.profileHistory.length > 0 ? (
            <div className="app-stack app-stack--sm">
              <span className="sp-field__label">Previous preparation targets (preserved)</span>
              <div className="sp-chips" role="group" aria-label="Previous preparation targets">
                {memory.profileHistory.slice(0, 4).map((h, i) => (
                  <Chip key={`${h.archivedAt}-${i}`}>
                    {[h.exam_or_certification, h.target_company, h.role_or_apprenticeship].filter(Boolean).join(" · ") || "Previous target"}
                  </Chip>
                ))}
              </div>
            </div>
          ) : null}
          {memory.frequentTopics.length > 0 ? (
            <div className="app-stack app-stack--sm">
              <span className="sp-field__label">Frequently selected topics</span>
              <div className="sp-chips" role="group" aria-label="Frequently selected topics">
                {memory.frequentTopics.slice(0, 6).map((ft) => (
                  <Chip key={ft.title} selected>
                    {ft.title} ({ft.count})
                  </Chip>
                ))}
              </div>
            </div>
          ) : null}
          {cachedItemsCount > 0 ? (
            <div>
              <Button
                size="sm"
                variant="secondary"
                icon="refresh-cw"
                onClick={() => {
                  clearCache();
                  toast("Cached generations cleared — next study request will regenerate fresh material");
                }}
              >
                Force regenerate on next request ({plural(cachedItemsCount, "item")})
              </Button>
            </div>
          ) : null}
        </div>,
        3,
      )}

      {group(
        "Appearance",
        <div className="app-stack app-stack--sm">
          <ThemeSwitcher fullWidth defaultValue={profile.theme as ThemeMode} onChange={(m) => saveNow({ theme: m }, "Appearance saved")} />
          <p className="app-caption app-muted app-p">System follows your phone or computer setting.</p>
          <span className="sp-field__label" style={{ marginTop: 8 }}>Language</span>
          <LanguageSwitcher fullWidth defaultValue={profile.preferred_language} onChange={(c) => saveNow({ preferred_language: c as "en" | "hi" | "or" }, "Language saved")} />
          <p className="app-caption app-muted app-p">New lessons, quizzes and cards are written in this language.</p>
        </div>,
        2,
      )}

      {group(
        "Study preferences",
        <div>
          <Switch label="Show my streak" description="On the Today screen" checked={prefs.show_streak ?? true} onChange={(on) => setPref({ show_streak: on }, on ? "Streak shown" : "Streak hidden")} />
          <Switch label="Sounds and vibration" description="On quiz answers and card flips" checked={prefs.sound_effects ?? false} onChange={(on) => setPref({ sound_effects: on }, on ? "Sounds on" : "Sounds off")} />
          <Switch label="Review questions I miss" description="Missed quiz questions come back as review cards" checked={prefs.review_missed_questions ?? true} onChange={(on) => setPref({ review_missed_questions: on }, on ? "Missed questions go to Review" : "Missed questions won't be added")} />
          <Switch label="Use my notes in lessons" description="Ground new lessons in the notes in your Vault" checked={prefs.use_my_documents_in_lessons ?? true} onChange={(on) => setPref({ use_my_documents_in_lessons: on }, "Preference saved")} />
          <Switch
            label="Low-data mode"
            description={lowData.fromBrowser && !prefs.low_bandwidth ? "On because your browser is saving data. Turn on to keep it on everywhere." : "Text first, no web fonts or motion, data estimates on videos, and less background refreshing"}
            checked={prefs.low_bandwidth ?? false}
            onChange={(on) => setPref({ low_bandwidth: on }, on ? "Low-data mode on" : "Low-data mode off")}
          />
          <TopicRow title="Study reminders" meta={prefs.reminders?.enabled ? `On · ${prefs.reminders.time ?? "19:00"}` : "Off"} icon="bell" tone="sun" action={<Button size="sm" variant="secondary" onClick={() => router.push("/notifications")}>Edit</Button>} />
          <TopicRow
            title="Show me around"
            meta="Replay the short tour of Today and your next lesson"
            icon="map"
            tone="sage"
            action={<Button size="sm" variant="secondary" onClick={() => { askReplay(); router.push("/today"); }}>Start</Button>}
          />
        </div>,
        3,
      )}

      {isDemo ? null : group(
        "Study together",
        <div>
          <TopicRow title="Study groups" meta="Share roadmaps and playlists with classmates or a mentor" icon="users" tone="sage" action={<Button size="sm" variant="secondary" onClick={() => router.push("/groups")}>Open</Button>} />
          <TopicRow title="Playlists" meta="Your ordered study lists" icon="list-video" tone="lilac" action={<Button size="sm" variant="secondary" onClick={() => router.push("/playlists")}>Open</Button>} />
        </div>,
        3,
      )}

      {usage.data && (usage.data.ai_generations.limit || usage.data.tutor_messages.limit || usage.data.video_searches.limit)
        ? group(
            "Today's allowance",
            <div className="app-stack app-stack--sm">
              <ProgressBar
                value={allowanceLeft(usage.data.ai_generations) * 100}
                label={`AI generations · ${allowanceLabel(usage.data.ai_generations)}`}
                showValue={false}
                tone={allowanceLeft(usage.data.ai_generations) > 0.2 ? "primary" : "sun"}
              />
              <ProgressBar
                value={allowanceLeft(usage.data.tutor_messages) * 100}
                label={`Tutor messages · ${allowanceLabel(usage.data.tutor_messages)}`}
                showValue={false}
                tone={allowanceLeft(usage.data.tutor_messages) > 0.2 ? "primary" : "sun"}
              />
              <ProgressBar
                value={allowanceLeft(usage.data.video_searches) * 100}
                label={`Live video searches · ${allowanceLabel(usage.data.video_searches)}`}
                showValue={false}
                tone={allowanceLeft(usage.data.video_searches) > 0.2 ? "primary" : "sun"}
              />
              <p className="app-caption app-muted app-p">
                New roadmaps, lessons, quizzes and flashcards each use one AI generation. Your tutor has its own
                allowance, and studying what you already have is always free. {resetLabel(usage.data.resets_at)}.
              </p>
            </div>,
            4,
          )
        : null}

      {group(
        "Your data",
        <div className="app-stack app-stack--sm">
          <p className="app-p app-muted">Download everything StudyPilot holds about you: goals, roadmaps, quizzes, cards and AI questions.</p>
          <ExportButton type="data_export" format="json" label="Download my data" fullWidth />
          {exportsList.data?.length ? (
            <div className="app-stack app-stack--sm">
              {exportsList.data.slice(0, 4).map((e) => (
                <p key={e.id} className="app-caption app-p">
                  <strong>{e.filename ?? e.export_type.replace(/_/g, " ")}</strong> · {e.status === "completed" ? relativeTime(e.completed_at ?? e.created_at) : e.status}
                </p>
              ))}
            </div>
          ) : null}
        </div>,
        5,
      )}

      {group(
        "Account",
        <div className="app-stack app-stack--sm">
          <Button
            variant="secondary"
            fullWidth
            icon="log-out"
            onClick={() => router.push("/signed-out")}
          >
            Sign out
          </Button>
          {confirmDelete ? (
            <NoticeBanner tone="error" title="Delete your account?">
              <div className="app-stack app-stack--sm">
                <span>Your goals, lessons, quizzes, cards, AI questions and uploaded files are removed for good. This can&apos;t be undone.</span>
                <div className="app-row" style={{ gap: 8 }}>
                  <Button size="sm" variant="danger" loading={deleteAccount.isPending} onClick={() => deleteAccount.mutate()}>Delete everything</Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>Keep my account</Button>
                </div>
              </div>
            </NoticeBanner>
          ) : (
            <Button variant="ghost" fullWidth onClick={() => setConfirmDelete(true)}>Delete my account</Button>
          )}
        </div>,
        6,
      )}

      <Footer authorHref="https://rishicreates20.github.io/portfolio" />

      {saveState !== "idle" ? (
        <div className="app-thumb">
          <SaveBar
            state={saveState}
            onSave={saveDetails}
            onDiscard={() => {
              setForm(initial);
              setMinutesError(undefined);
              setSaveState("idle");
            }}
          />
        </div>
      ) : null}

      <AppSheet open={avatarOpen} title="Choose your picture" onClose={() => setAvatarOpen(false)}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }} role="group" aria-label="Pictures">
          {AVATARS.map((a) => (
            <button
              key={a}
              type="button"
              aria-pressed={profile.avatar === a}
              aria-label={a}
              className="sp-option"
              style={{ display: "grid", placeItems: "center", padding: 8, minHeight: 0 }}
              onClick={() => {
                saveNow({ avatar: a as ProfileUpdate["avatar"] }, "Picture updated");
                setAvatarOpen(false);
              }}
            >
              <Illustration name={a} size={56} />
            </button>
          ))}
        </div>
      </AppSheet>
    </>
  );
}
