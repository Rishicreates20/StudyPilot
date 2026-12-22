"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Badge, Button, Card, Chip, EmptyState, IconButton, Input, MasteryBadge, NoticeBanner, Panel, ProgressBar, ProgressRing,
  Roadmap, SegmentedControl, Skeleton, TopBar, TopicRow,
} from "@/components/ds";
import { useToast } from "@/components/providers/toast";
import { Frame, Nav } from "@/components/shell/frame";
import { AppSheet } from "@/components/shell/sheet";
import { ErrorNotice, ScreenSkeleton } from "@/components/shell/states";
import { ExportButton } from "@/features/export-button";
import { ShareSheet } from "@/features/share-sheet";
import { ShareToGroupSheet } from "@/features/study/share-to-group-sheet";
import { errorMessage } from "@/lib/api/errors";
import { qk, useCoverage, useCurrentRoadmap, useGoalProgress, useGoals, useJob, useRoadmapVersions } from "@/lib/api/queries";
import type { Goal, Roadmap as RoadmapT, Topic } from "@/lib/api/types";
import { isDemo } from "@/lib/env";
import { minutesLabel, plural } from "@/lib/format";
import { mutations } from "@/lib/mutations";

function RoadmapScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const goals = useGoals();
  const visible = useMemo(() => (goals.data ?? []).filter((g) => g.status !== "archived"), [goals.data]);
  const goalId = params.get("goal") ?? visible.find((g) => g.status === "active")?.id ?? visible[0]?.id;
  const goal = goals.data?.find((g) => g.id === goalId);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  return (
    <Frame>
      <TopBar
        title="Roadmap"
        onBack={() => router.push("/today")}
        backLabel="Back to Today"
        actions={
          <div className="app-row" style={{ gap: 8 }}>
            {goal?.active_roadmap_id ? <IconButton icon="share" label="Share progress" variant="secondary" onClick={() => setShareOpen(true)} /> : null}
            {goal ? <IconButton icon="settings" label="Goal settings" variant="secondary" onClick={() => setSettingsOpen(true)} /> : null}
            <IconButton icon="plus" label="New goal" variant="secondary" onClick={() => router.push("/onboarding?new=1")} />
          </div>
        }
      />
      <main className="app-main">
        {goals.isPending ? (
          <ScreenSkeleton />
        ) : goals.error ? (
          <ErrorNotice error={goals.error} title="Couldn't load your goals" onRetry={() => goals.refetch()} />
        ) : !goal ? (
          <EmptyState
            illustration="target"
            title="No goals yet"
            description="Set a goal and we'll turn it into a day-by-day roadmap you can review before you start."
            actionLabel="Set a goal"
            onAction={() => router.push("/onboarding?new=1")}
          />
        ) : (
          <>
            {visible.length > 1 ? (
              <div className="sp-scroll-x" role="group" aria-label="Goals">
                {visible.map((g) => (
                  <Chip key={g.id} selected={g.id === goal.id} onClick={() => router.replace(`/roadmap?goal=${g.id}`)}>
                    {g.title}
                  </Chip>
                ))}
              </div>
            ) : null}
            <GoalRoadmap goal={goal} />
          </>
        )}
      </main>
      <Nav />
      {goal ? <GoalSettings goal={goal} open={settingsOpen} onClose={() => setSettingsOpen(false)} /> : null}
      {goal?.active_roadmap_id ? <ShareSheet goal={goal} open={shareOpen} onClose={() => setShareOpen(false)} /> : null}
    </Frame>
  );
}

function GoalRoadmap({ goal }: { goal: Goal }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const roadmap = useCurrentRoadmap(goal.id);
  const progress = useGoalProgress(goal.active_roadmap_id ? goal.id : undefined);
  const [jobId, setJobId] = useState<string | null>(null);
  const job = useJob(jobId);
  const [view, setView] = useState<"path" | "list">("path");
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [regenOpen, setRegenOpen] = useState(false);

  useEffect(() => {
    if (!job.data) return;
    if (job.data.status === "completed") {
      setJobId(null);
      qc.invalidateQueries({ queryKey: ["roadmap"] });
      qc.invalidateQueries({ queryKey: ["goals"] });
      toast("Your new roadmap is ready to review");
    }
  }, [job.data, qc, toast]);

  const generate = useMutation({
    mutationFn: (instructions?: string) => mutations.generateRoadmap(goal.id, instructions),
    onSuccess: (r) => {
      setJobId(r.job_id);
      setRegenOpen(false);
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const activate = useMutation({
    mutationFn: (id: string) => mutations.activateRoadmap(id),
    onSuccess: () => {
      qc.invalidateQueries();
      setVersionsOpen(false);
      toast("Roadmap started");
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const nextStep = useMutation({
    mutationFn: () => mutations.nextStep(goal.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["recommendations"] });
      router.push("/today");
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });

  const fromModule = useMutation({
    mutationFn: (moduleId: string) => mutations.playlistFromModule(moduleId),
    onSuccess: (p) => {
      qc.invalidateQueries({ queryKey: qk.playlists });
      toast({ message: `Playlist “${p.title}” made`, actionLabel: "Open", onAction: () => router.push(`/playlists/${p.id}`) });
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });

  const generating = !!jobId && !(job.data && ["failed", "dead", "cancelled"].includes(job.data.status));
  const jobFailed = job.data && ["failed", "dead", "cancelled"].includes(job.data.status);

  if (roadmap.isPending) return <ScreenSkeleton />;
  if (roadmap.error) return <ErrorNotice error={roadmap.error} title="Couldn't load your roadmap" onRetry={() => roadmap.refetch()} />;

  const rm = roadmap.data;
  const statusBlock = generating ? (
    <Card surface="outlined" padding="sm">
      <ProgressBar value={job.data?.progress ?? 5} label={job.data?.stage ? `Planning: ${job.data.stage.replace(/_/g, " ")}` : "Generating your roadmap…"} />
    </Card>
  ) : jobFailed ? (
    <NoticeBanner tone="error" title="We couldn't build the roadmap">
      <div className="app-stack app-stack--sm">
        <span>{job.data?.error_message ?? "Something went wrong while planning."}</span>
        <div>
          <Button size="sm" variant="secondary" icon="refresh-cw" onClick={() => generate.mutate(undefined)}>Try again</Button>
        </div>
      </div>
    </NoticeBanner>
  ) : null;

  if (!rm) {
    return (
      <>
        {statusBlock}
        {!generating ? (
          <EmptyState
            illustration="plane"
            title="No roadmap yet"
            description={`We'll plan “${goal.title}” around ${goal.daily_minutes} minutes a day.`}
            actionLabel="Generate roadmap"
            onAction={() => generate.mutate(undefined)}
          />
        ) : null}
      </>
    );
  }

  const topics = rm.modules.flatMap((m) => m.topics);
  const firstOpen = topics.find((t) => t.status === "active") ?? topics.find((t) => t.status !== "completed");
  const isDraft = rm.status !== "active";
  const done = topics.filter((t) => t.status === "completed").length;

  return (
    <>
      {statusBlock}
      <Panel
        eyebrow={`${goal.status === "paused" ? "Paused · " : ""}${plural(topics.length, "topic")} · ${minutesLabel(rm.total_minutes)} · ${rm.plan_days} days`}
        title={rm.title}
        description={rm.summary ?? undefined}
        className="sp-enter"
      >
        <Card padding="sm">
          <div className="app-row" style={{ gap: 16 }}>
            <ProgressRing value={rm.progress_percent} size={64} label="Roadmap progress" />
            <div style={{ flex: 1 }}>
              <strong>{done} of {plural(topics.length, "topic")} done</strong>
              <p className="app-p app-muted" style={{ marginTop: 2 }}>
                {progress.data?.average_mastery != null ? `Average mastery ${Math.round(progress.data.average_mastery)}%` : "Take a quiz to measure mastery"}
              </p>
            </div>
          </div>
        </Card>
        {isDraft ? (
          <Button size="lg" fullWidth icon="play" loading={activate.isPending} onClick={() => activate.mutate(rm.id)}>
            Start this roadmap
          </Button>
        ) : firstOpen ? (
          <Button size="lg" fullWidth variant="sun" iconEnd="chevron-right" onClick={() => router.push(`/learn/${firstOpen.id}`)}>
            {firstOpen.status === "active" ? "Continue lesson" : "Start next topic"}
          </Button>
        ) : (
          <Button size="lg" fullWidth icon="sparkles" loading={nextStep.isPending} onClick={() => nextStep.mutate()}>
            What should I study next?
          </Button>
        )}
      </Panel>

      {!isDraft && !isDemo ? <StudyTools goal={goal} /> : null}

      {isDraft ? (
        <NoticeBanner tone="info" title={`Version ${rm.version} · not started`}>
          Look through the plan below. Start it when it looks right, or regenerate it with your own instructions.
        </NoticeBanner>
      ) : null}
      {rm.generation.origin === "ai" || rm.generation.provider ? (
        <p className="app-caption app-muted app-p">AI-generated plan. You can regenerate it at any time; earlier versions are kept.</p>
      ) : null}

      <div className="app-row app-row--between">
        <SegmentedControl
          label="View"
          value={view}
          onChange={(v) => setView(v as "path" | "list")}
          options={[
            { value: "path", label: "Path" },
            { value: "list", label: "Topics" },
          ]}
        />
        <div className="app-row" style={{ gap: 8 }}>
          <IconButton icon="rotate-ccw" label="Roadmap versions" variant="secondary" size="sm" onClick={() => setVersionsOpen(true)} />
          <IconButton icon="refresh-cw" label="Regenerate roadmap" variant="secondary" size="sm" disabled={generating} onClick={() => setRegenOpen(true)} />
        </div>
      </div>

      {view === "path" ? (
        <Roadmap
          modules={rm.modules.map((m) => ({
            title: m.title,
            topics: m.topics.map((t) => ({
              title: t.title,
              minutes: t.estimated_minutes,
              status: (isDraft ? "upcoming" : t.status) as "completed" | "active" | "upcoming",
              score: t.mastery_score ?? undefined,
              action: t.status === "active" ? (
                <Button size="sm" iconEnd="chevron-right" onClick={() => router.push(`/learn/${t.id}`)}>
                  Continue lesson
                </Button>
              ) : undefined,
            })),
          }))}
        />
      ) : (
        <TopicList rm={rm} onOpen={(t) => router.push(`/learn/${t.id}`)} onPlaylist={isDraft || isDemo ? undefined : (moduleId) => fromModule.mutate(moduleId)} />
      )}

      {progress.data && progress.data.weakest_topics.length ? (
        <section className="app-stack">
          <h2 className="sp-display app-h2">Needs another look</h2>
          {progress.data.weakest_topics.slice(0, 3).map((t) => (
            <TopicRow
              key={t.topic_id}
              title={t.topic_title}
              meta={`${Math.round(t.mastery_score)}% mastery · ${plural(t.questions_answered, "question")} answered`}
              icon="lightbulb"
              tone="coral"
              action={<IconButton icon="chevron-right" label={`Revise ${t.topic_title}`} onClick={() => router.push(`/learn/${t.topic_id}`)} />}
            />
          ))}
        </section>
      ) : null}

      <ExportButton type="roadmap" roadmapId={rm.id} goalId={goal.id} label="Download roadmap (PDF)" variant="ghost" fullWidth />

      <VersionsSheet goalId={goal.id} current={rm} open={versionsOpen} onClose={() => setVersionsOpen(false)} onActivate={(id) => activate.mutate(id)} activating={activate.isPending} />
      <RegenerateSheet open={regenOpen} onClose={() => setRegenOpen(false)} busy={generate.isPending} onGenerate={(i) => generate.mutate(i)} />
    </>
  );
}

/** Syllabus coverage, study groups and playlists for this goal. */
function StudyTools({ goal }: { goal: Goal }) {
  const router = useRouter();
  const cov = useCoverage(goal.id);
  const [shareOpen, setShareOpen] = useState(false);
  const c = cov.data;
  return (
    <section className="app-stack app-stack--sm" aria-label="Study tools">
      <TopicRow
        title={c ? c.syllabus.title : "Match to a syllabus"}
        meta={c ? `${c.units_matched} of ${plural(c.units_total, "unit")} covered${c.weak_units ? ` · ${c.weak_units} weak` : ""}` : "See which exam or course units your roadmap covers"}
        icon="graduation-cap"
        tone="sun"
        action={<IconButton icon="chevron-right" label="Open syllabus" onClick={() => router.push(`/syllabus?goal=${goal.id}`)} />}
      />
      <TopicRow
        title="Share with a study group"
        meta="Classmates or a mentor see this roadmap read-only"
        icon="users"
        tone="sage"
        action={<IconButton icon="chevron-right" label="Share with a study group" onClick={() => setShareOpen(true)} />}
      />
      <ShareToGroupSheet open={shareOpen} onClose={() => setShareOpen(false)} target={{ kind: "roadmap", goalId: goal.id, title: goal.title }} />
    </section>
  );
}

function TopicList({ rm, onOpen, onPlaylist }: { rm: RoadmapT; onOpen: (t: Topic) => void; onPlaylist?: (moduleId: string) => void }) {
  let day = 0;
  return (
    <div className="app-stack">
      {rm.modules.map((m, mi) => (
        <section key={m.id} className="app-stack app-stack--sm" aria-label={m.title}>
          <div className="app-row app-row--between">
            <h3 className="app-p" style={{ fontWeight: 600 }}>
              {m.title} <span className="app-caption app-muted">Module {mi + 1}</span>
            </h3>
            {onPlaylist ? <Button size="sm" variant="ghost" icon="list-video" onClick={() => onPlaylist(m.id)}>Playlist</Button> : null}
          </div>
          {m.topics.map((t) => {
            day++;
            return (
              <TopicRow
                key={t.id}
                title={t.title}
                meta={`Day ${day} · ${t.estimated_minutes} min · ${t.difficulty}`}
                icon={t.status === "completed" ? "circle-check" : t.status === "active" ? "book-open" : "map"}
                tone={t.status === "completed" ? "sage" : t.status === "active" ? "sun" : "primary"}
                badge={t.mastery_score ? <MasteryBadge score={Math.round(t.mastery_score)} /> : undefined}
                action={<IconButton icon="chevron-right" label={`Open ${t.title}`} onClick={() => onOpen(t)} />}
              />
            );
          })}
        </section>
      ))}
    </div>
  );
}

function VersionsSheet(props: { goalId: string; current: RoadmapT; open: boolean; onClose: () => void; onActivate: (id: string) => void; activating: boolean }) {
  const versions = useRoadmapVersions(props.goalId, props.open);
  return (
    <AppSheet open={props.open} title="Roadmap versions" onClose={props.onClose}>
      <p className="app-p app-muted">Regenerating never overwrites a plan. Switch back to any earlier version here.</p>
      {versions.isPending ? (
        <Skeleton height={64} />
      ) : versions.error ? (
        <ErrorNotice error={versions.error} onRetry={() => versions.refetch()} />
      ) : (
        <div className="app-stack app-stack--sm">
          {versions.data?.map((v) => (
            <Card key={v.id} surface="outlined" padding="sm">
              <div className="app-row app-row--between">
                <div>
                  <strong>Version {v.version}</strong>
                  <p className="app-p app-caption app-muted">
                    {new Date(v.generated_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · {minutesLabel(v.total_minutes)}
                  </p>
                </div>
                {v.status === "active" ? (
                  <Badge tone="primary" icon="check">In use</Badge>
                ) : (
                  <Button size="sm" variant="secondary" loading={props.activating} onClick={() => props.onActivate(v.id)}>
                    Use this one
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </AppSheet>
  );
}

function RegenerateSheet(props: { open: boolean; onClose: () => void; busy: boolean; onGenerate: (instructions?: string) => void }) {
  const [text, setText] = useState("");
  return (
    <AppSheet
      open={props.open}
      title="Regenerate roadmap"
      onClose={props.onClose}
      footer={[
        <Button key="c" variant="secondary" onClick={props.onClose}>Cancel</Button>,
        <Button key="g" icon="sparkles" loading={props.busy} onClick={() => props.onGenerate(text.trim() || undefined)}>
          {props.busy ? "Generating…" : "Generate"}
        </Button>,
      ]}
    >
      <Input
        label="Anything to change? (optional)"
        multiline
        rows={4}
        maxLength={1000}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="e.g. More practice on word problems, skip the basics I already know"
        hint="Your current version stays available under Versions"
      />
    </AppSheet>
  );
}

function GoalSettings({ goal, open, onClose }: { goal: Goal; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const router = useRouter();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const update = useMutation({
    mutationFn: (status: "active" | "paused" | "archived") => mutations.updateGoal(goal.id, { status }),
    onSuccess: (g) => {
      qc.invalidateQueries();
      toast(g.status === "paused" ? "Goal paused" : g.status === "archived" ? "Goal archived" : "Goal resumed");
      onClose();
      if (g.status === "archived") router.replace("/roadmap");
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const remove = useMutation({
    mutationFn: () => mutations.deleteGoal(goal.id),
    onSuccess: () => {
      qc.invalidateQueries();
      toast("Goal deleted");
      onClose();
      router.replace("/roadmap");
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });

  return (
    <AppSheet open={open} title={goal.title} onClose={() => { setConfirmDelete(false); onClose(); }}>
      <p className="app-p app-muted">
        {goal.daily_minutes} min a day · {goal.plan_days}-day plan{goal.target_date ? ` · target ${goal.target_date}` : ""}
      </p>
      {confirmDelete ? (
        <NoticeBanner tone="error" title="Delete this goal?">
          <div className="app-stack app-stack--sm">
            <span>Its roadmaps, lessons and progress are removed for good. Archive it instead to keep the history.</span>
            <div className="app-row" style={{ gap: 8 }}>
              <Button size="sm" variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>Delete goal</Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>Keep it</Button>
            </div>
          </div>
        </NoticeBanner>
      ) : (
        <div className="app-stack app-stack--sm">
          {goal.status === "paused" ? (
            <Button fullWidth icon="play" loading={update.isPending} onClick={() => update.mutate("active")}>Resume goal</Button>
          ) : (
            <Button fullWidth variant="secondary" icon="pause" loading={update.isPending} onClick={() => update.mutate("paused")}>Pause goal</Button>
          )}
          <Button fullWidth variant="secondary" icon="save" loading={update.isPending} onClick={() => update.mutate("archived")}>Archive goal</Button>
          <Button fullWidth variant="ghost" onClick={() => setConfirmDelete(true)}>Delete goal</Button>
        </div>
      )}
    </AppSheet>
  );
}

export default function RoadmapPage() {
  return (
    <Suspense>
      <RoadmapScreen />
    </Suspense>
  );
}
