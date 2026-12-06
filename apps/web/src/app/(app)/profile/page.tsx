"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Button, Card, Footer, Illustration, Input, LanguageSwitcher, NoticeBanner, ProfileCard, ProgressBar, SaveBar, SegmentedControl,
  Switch, ThemeSwitcher, TopBar, TopicRow,
} from "@/components/ds";
import type { IllustrationName, ThemeMode } from "@/components/ds";
import { useAuth } from "@/components/providers/auth";
import { useToast } from "@/components/providers/toast";
import { Frame, Nav } from "@/components/shell/frame";
import { AppSheet } from "@/components/shell/sheet";
import { ErrorNotice, ScreenSkeleton } from "@/components/shell/states";
import { ExportButton } from "@/features/export-button";
import { errorMessage } from "@/lib/api/errors";
import { qk, useExports, useMe, useOverview, useUsage } from "@/lib/api/queries";
import { allowanceLabel, allowanceLeft, resetLabel } from "@/lib/limits";
import type { Profile, ProfileUpdate, StudyPreferences } from "@/lib/api/types";
import { LANGUAGE_LABELS, minutesLabel, relativeTime } from "@/lib/format";
import { mutations } from "@/lib/mutations";
import { useLowData } from "@/lib/low-data";

const AVATARS: IllustrationName[] = ["student", "mentor", "book", "plane", "trophy", "bulb", "target"];
type Level = "beginner" | "intermediate" | "advanced";

export default function ProfilePage() {
  const me = useMe();
  return (
    <Frame>
      <TopBar title="Profile" />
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
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // "Your details" form, saved with the SaveBar.
  const initial = {
    display_name: profile.display_name ?? (session?.user?.user_metadata?.full_name as string | undefined)?.slice(0, 80) ?? "",
    class_label: profile.class_label ?? "",
    daily_minutes: String(profile.daily_minutes),
    learning_level: (profile.learning_level as Level) ?? "beginner",
  };
  const [form, setForm] = useState(initial);
  const [saveState, setSaveState] = useState<"idle" | "dirty" | "saving" | "saved" | "error">("idle");
  const [minutesError, setMinutesError] = useState<string>();
  const edit = (patch: Partial<typeof form>) => {
    setForm((f) => ({ ...f, ...patch }));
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
    try {
      await patch.mutateAsync({
        display_name: form.display_name.trim() || null,
        class_label: form.class_label.trim() || null,
        daily_minutes: minutes,
        learning_level: form.learning_level,
      });
      setSaveState("saved");
    } catch (e) {
      setSaveState("error");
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
          <Input label="Class or course" value={form.class_label} onChange={(e) => edit({ class_label: e.target.value })} placeholder="e.g. Class 10 · CBSE" maxLength={80} />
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
            <span className="sp-field__label">Level</span>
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
        </div>,
        3,
      )}

      {group(
        "Study together",
        <div>
          <TopicRow title="Study groups" meta="Share roadmaps and playlists with classmates or a mentor" icon="users" tone="sage" action={<Button size="sm" variant="secondary" onClick={() => router.push("/groups")}>Open</Button>} />
          <TopicRow title="Playlists" meta="Your ordered study lists" icon="list-video" tone="lilac" action={<Button size="sm" variant="secondary" onClick={() => router.push("/playlists")}>Open</Button>} />
        </div>,
        3,
      )}

      {usage.data && (usage.data.ai_generations.limit || usage.data.video_searches.limit)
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
                value={allowanceLeft(usage.data.video_searches) * 100}
                label={`Live video searches · ${allowanceLabel(usage.data.video_searches)}`}
                showValue={false}
                tone={allowanceLeft(usage.data.video_searches) > 0.2 ? "primary" : "sun"}
              />
              <p className="app-caption app-muted app-p">
                New roadmaps, lessons, quizzes, flashcards and tutor answers each use one AI generation. Studying what you
                already have is always free. {resetLabel(usage.data.resets_at)}.
              </p>
            </div>,
            4,
          )
        : null}

      {group(
        "Your data",
        <div className="app-stack app-stack--sm">
          <p className="app-p app-muted">Download everything StudyPilot holds about you: goals, roadmaps, quizzes and cards.</p>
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
                <span>Your goals, lessons, quizzes, cards and uploaded files are removed for good. This can&apos;t be undone.</span>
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
