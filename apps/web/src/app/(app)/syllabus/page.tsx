"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Badge, Button, Card, Chip, EmptyState, IconButton, Input, NoticeBanner, Panel, ProgressBar, SegmentedControl, TopBar, TopicRow,
} from "@/components/ds";
import { useToast } from "@/components/providers/toast";
import { Frame, Nav } from "@/components/shell/frame";
import { AppSheet } from "@/components/shell/sheet";
import { ErrorNotice, ScreenSkeleton } from "@/components/shell/states";
import { errorMessage } from "@/lib/api/errors";
import { qk, useCoverage, useDocuments, useGoals, useJob, useSyllabi } from "@/lib/api/queries";
import type { Goal, SyllabusCoverage, UnitCoverage } from "@/lib/api/types";
import { plural } from "@/lib/format";
import { mutations } from "@/lib/mutations";

const STATUS: Record<UnitCoverage["status"], { label: string; tone: "danger" | "neutral" | "primary" | "mastered" }> = {
  unmatched: { label: "Not covered", tone: "danger" },
  planned: { label: "Planned", tone: "neutral" },
  in_progress: { label: "In progress", tone: "primary" },
  completed: { label: "Done", tone: "mastered" },
};

function SyllabusScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const goals = useGoals();
  const visible = useMemo(() => (goals.data ?? []).filter((g) => g.status !== "archived"), [goals.data]);
  const goalId = params.get("goal") ?? visible.find((g) => g.status === "active")?.id ?? visible[0]?.id;
  const goal = goals.data?.find((g) => g.id === goalId);

  return (
    <Frame>
      <TopBar title="Syllabus" onBack={() => router.push(goal ? `/roadmap?goal=${goal.id}` : "/roadmap")} backLabel="Back to roadmap" />
      <main className="app-main">
        {goals.isPending ? (
          <ScreenSkeleton />
        ) : goals.error ? (
          <ErrorNotice error={goals.error} onRetry={() => goals.refetch()} />
        ) : !goal ? (
          <EmptyState illustration="target" title="No goals yet" description="Set a goal first, then match it to your exam or course syllabus." actionLabel="Set a goal" onAction={() => router.push("/onboarding?new=1")} />
        ) : (
          <>
            {visible.length > 1 ? (
              <div className="sp-scroll-x" role="group" aria-label="Goals">
                {visible.map((g) => (
                  <Chip key={g.id} selected={g.id === goal.id} onClick={() => router.replace(`/syllabus?goal=${g.id}`)}>
                    {g.title}
                  </Chip>
                ))}
              </div>
            ) : null}
            <GoalSyllabus key={goal.id} goal={goal} />
          </>
        )}
      </main>
      <Nav />
    </Frame>
  );
}

function GoalSyllabus({ goal }: { goal: Goal }) {
  const cov = useCoverage(goal.id);
  if (cov.isPending) return <ScreenSkeleton />;
  if (cov.error) return <ErrorNotice error={cov.error} title="Couldn't load the syllabus" onRetry={() => cov.refetch()} />;
  return cov.data ? <Coverage goal={goal} cov={cov.data} /> : <Picker goal={goal} />;
}

function Picker({ goal }: { goal: Goal }) {
  const qc = useQueryClient();
  const toast = useToast();
  const syllabi = useSyllabi();
  const [addOpen, setAddOpen] = useState(false);
  const link = useMutation({
    mutationFn: (id: string) => mutations.setGoalSyllabus(goal.id, id),
    onSuccess: (c) => {
      qc.setQueryData(qk.coverage(goal.id), c);
      qc.invalidateQueries({ queryKey: ["goals"] });
      toast(`Linked to ${c.syllabus.title}`);
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const builtIn = (syllabi.data ?? []).filter((s) => s.built_in);
  const mine = (syllabi.data ?? []).filter((s) => !s.built_in);

  return (
    <>
      <Panel eyebrow={goal.title} title="Match to a syllabus" description="Pick your exam, board or course syllabus. We'll show which units your roadmap covers, which are weak and which are missing." className="sp-enter" />
      {syllabi.error ? <ErrorNotice error={syllabi.error} onRetry={() => syllabi.refetch()} /> : null}
      {mine.length ? (
        <section className="app-stack app-stack--sm">
          <h2 className="sp-display app-h2">Yours</h2>
          {mine.map((s) => (
            <TopicRow key={s.id} title={s.title} meta={[s.exam, plural(s.unit_count, "unit")].filter(Boolean).join(" · ")} icon="file-text" tone="lilac"
              action={<Button size="sm" variant="secondary" loading={link.isPending && link.variables === s.id} onClick={() => link.mutate(s.id)}>Use</Button>} />
          ))}
        </section>
      ) : null}
      <section className="app-stack app-stack--sm">
        <h2 className="sp-display app-h2">Exams and boards</h2>
        {builtIn.map((s) => (
          <TopicRow key={s.id} title={s.title} meta={`${plural(s.unit_count, s.kind === "exam" ? "section" : "chapter")}`} icon="graduation-cap" tone="sun"
            action={<Button size="sm" variant="secondary" loading={link.isPending && link.variables === s.id} onClick={() => link.mutate(s.id)}>Use</Button>} />
        ))}
        <p className="app-caption app-muted app-p">Outlines follow the NCERT textbooks and the GATE brochure. Boards change syllabi, so check the current official one.</p>
      </section>
      <Button variant="secondary" fullWidth icon="plus" onClick={() => setAddOpen(true)}>Add your own syllabus</Button>
      <AddSyllabusSheet open={addOpen} onClose={() => setAddOpen(false)} onAdded={(id) => link.mutate(id)} />
    </>
  );
}

function AddSyllabusSheet({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (id: string) => void }) {
  const qc = useQueryClient();
  const [from, setFrom] = useState<"paste" | "vault">("paste");
  const [title, setTitle] = useState("");
  const [exam, setExam] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const docs = useDocuments();
  const ready = (docs.data ?? []).filter((d) => (d.status === "ready" || d.status === "partial") && d.kind !== "video" && d.kind !== "link");

  const create = useMutation({
    mutationFn: (documentId?: string) =>
      mutations.createSyllabus({ title: title.trim() || "My syllabus", exam: exam.trim() || null, text: documentId ? null : text, document_id: documentId ?? null }),
    onSuccess: (s) => {
      qc.invalidateQueries({ queryKey: qk.syllabi });
      onClose();
      onAdded(s.id);
    },
    onError: (e) => setError(errorMessage(e)),
  });

  return (
    <AppSheet open={open} title="Add your syllabus" onClose={onClose}>
      <Input label="Name" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. CS201 Data Structures" maxLength={160} />
      <Input label="Exam, board or university (optional)" value={exam} onChange={(e) => setExam(e.target.value)} placeholder="e.g. Utkal University, Sem 3" maxLength={160} />
      <SegmentedControl label="From" fullWidth value={from} onChange={(v) => setFrom(v as "paste" | "vault")} options={[{ value: "paste", label: "Paste" }, { value: "vault", label: "From Vault" }]} />
      {error ? <NoticeBanner tone="error">{error}</NoticeBanner> : null}
      {from === "paste" ? (
        <>
          <Input
            label="Syllabus"
            multiline
            rows={8}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={"Unit 1: Arrays and strings\nUnit 2: Linked lists\n  - singly and doubly linked\nUnit 3: Trees"}
            hint="One unit or chapter per line. Indented or bulleted lines become its sub-topics."
            maxLength={20000}
          />
          <Button fullWidth disabled={text.trim().split("\n").filter(Boolean).length < 2} loading={create.isPending} onClick={() => { setError(undefined); create.mutate(undefined); }}>Add syllabus</Button>
        </>
      ) : ready.length ? (
        <div className="app-stack app-stack--sm">
          {ready.map((d) => (
            <TopicRow key={d.id} title={d.title} meta={d.filename ?? d.kind} icon="file-text" tone="primary"
              action={<Button size="sm" variant="secondary" loading={create.isPending && create.variables === d.id} onClick={() => { setError(undefined); create.mutate(d.id); }}>Use</Button>} />
          ))}
        </div>
      ) : (
        <EmptyState kind="notes" description="Upload your syllabus PDF to the Vault first, or paste it here." animated={false} />
      )}
    </AppSheet>
  );
}

type Filter = "all" | "missing" | "weak";

function Coverage({ goal, cov }: { goal: Goal; cov: SyllabusCoverage }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>("all");
  const [unitId, setUnitId] = useState<string | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const job = useJob(jobId);
  const missing = cov.units.filter((u) => u.status === "unmatched");

  useEffect(() => {
    if (job.data?.status === "completed") {
      setJobId(null);
      qc.invalidateQueries({ queryKey: ["roadmap"] });
      toast({ message: "A new roadmap version is ready to review", actionLabel: "Review", onAction: () => router.push(`/roadmap?goal=${goal.id}`) });
    } else if (job.data && ["failed", "dead", "cancelled"].includes(job.data.status)) {
      setJobId(null);
      toast({ tone: "error", message: job.data.error_message ?? "We couldn't build the roadmap. Try again." });
    }
  }, [job.data, qc, toast, router, goal.id]);

  const generate = useMutation({
    mutationFn: () =>
      mutations.generateRoadmap(
        goal.id,
        missing.length && cov.has_roadmap ? `Also cover these syllabus units: ${missing.map((u) => u.unit.title).join("; ")}`.slice(0, 1000) : undefined,
      ),
    onSuccess: (r) => setJobId(r.job_id),
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const unlink = useMutation({
    mutationFn: () => mutations.unlinkGoalSyllabus(goal.id),
    onSuccess: () => {
      qc.setQueryData(qk.coverage(goal.id), null);
      qc.invalidateQueries({ queryKey: ["goals"] });
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });

  const shown = cov.units.filter((u) => filter === "all" || (filter === "missing" ? u.status === "unmatched" : u.weak));
  const unit = cov.units.find((u) => u.unit.id === unitId);
  const busy = generate.isPending || !!jobId;

  return (
    <>
      <Panel eyebrow={[cov.syllabus.exam, goal.title].filter(Boolean).join(" · ")} title={cov.syllabus.title} description={cov.syllabus.source_note ?? undefined} className="sp-enter">
        <Card padding="sm">
          <div className="app-stack app-stack--sm">
            <ProgressBar value={cov.coverage_percent} label={`${cov.units_matched} of ${plural(cov.units_total, "unit")} in your roadmap`} showValue tone="primary" />
            <span className="app-caption app-muted">
              {plural(cov.units_completed, "unit")} done · {plural(cov.weak_units, "weak unit")} · {plural(missing.length, "unit")} not covered
            </span>
          </div>
        </Card>
        {!cov.has_roadmap ? (
          <Button size="lg" fullWidth icon="map" loading={busy} onClick={() => generate.mutate()}>Make a roadmap from this syllabus</Button>
        ) : missing.length ? (
          <Button fullWidth variant="secondary" icon="refresh-cw" loading={busy} onClick={() => generate.mutate()}>Plan the missing units</Button>
        ) : null}
        {busy ? <ProgressBar value={job.data?.progress ?? 5} label="Planning your roadmap…" showValue={false} /> : null}
      </Panel>

      <div className="sp-scroll-x" role="group" aria-label="Filter units">
        <Chip selected={filter === "all"} onClick={() => setFilter("all")}>All {cov.units_total}</Chip>
        <Chip selected={filter === "missing"} onClick={() => setFilter("missing")}>Not covered {missing.length}</Chip>
        <Chip selected={filter === "weak"} onClick={() => setFilter("weak")}>Weak {cov.weak_units}</Chip>
      </div>

      <div className="app-stack app-stack--sm">
        {shown.length === 0 ? <p className="app-p app-muted">Nothing here.</p> : null}
        {shown.map((u) => (
          <TopicRow
            key={u.unit.id}
            title={u.unit.code ? `${u.unit.code} · ${u.unit.title}` : u.unit.title}
            meta={[
              u.topics.length ? plural(u.topics.length, "topic") : "No topic in your roadmap",
              u.mastery_score != null ? `${Math.round(u.mastery_score)}% mastery` : null,
              u.saved_resources ? plural(u.saved_resources, "saved resource") : null,
            ].filter(Boolean).join(" · ")}
            icon={u.status === "completed" ? "circle-check" : u.status === "unmatched" ? "circle-alert" : "book-open"}
            tone={u.status === "completed" ? "sage" : u.status === "unmatched" ? "coral" : u.weak ? "sun" : "primary"}
            badge={
              <span className="app-row" style={{ gap: 4 }}>
                <Badge tone={STATUS[u.status].tone}>{STATUS[u.status].label}</Badge>
                {u.weak ? <Badge tone="developing">Weak</Badge> : null}
              </span>
            }
            action={<IconButton icon="chevron-right" label={`Open ${u.unit.title}`} onClick={() => setUnitId(u.unit.id)} />}
          />
        ))}
      </div>

      {cov.unplaced_topics.length ? (
        <section className="app-stack app-stack--sm">
          <h2 className="sp-display app-h2">Outside this syllabus</h2>
          <p className="app-caption app-muted app-p">Roadmap topics that don&apos;t match any unit. Open a unit to link one by hand.</p>
          {cov.unplaced_topics.map((t) => (
            <TopicRow key={t.topic_id} title={t.title} meta={t.status} icon="map" tone="lilac"
              action={<IconButton icon="chevron-right" label={`Open ${t.title}`} onClick={() => router.push(`/learn/${t.topic_id}`)} />} />
          ))}
        </section>
      ) : null}

      <Button variant="ghost" fullWidth loading={unlink.isPending} onClick={() => unlink.mutate()}>Use a different syllabus</Button>
      {unit ? <UnitSheet goal={goal} cov={cov} u={unit} onClose={() => setUnitId(null)} /> : null}
    </>
  );
}

function UnitSheet({ goal, cov, u, onClose }: { goal: Goal; cov: SyllabusCoverage; u: UnitCoverage; onClose: () => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const link = useMutation({
    mutationFn: (v: { topicId: string; linked: boolean }) => mutations.linkSyllabusTopic(goal.id, u.unit.id, v.topicId, v.linked),
    onSuccess: (c) => qc.setQueryData(qk.coverage(goal.id), c),
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const mapped = new Set(u.topics.map((t) => t.topic_id));
  // Every roadmap topic, unplaced ones first, for linking by hand.
  const all = new Map<string, { id: string; title: string }>();
  cov.unplaced_topics.forEach((t) => all.set(t.topic_id, { id: t.topic_id, title: t.title }));
  cov.units.forEach((x) => x.topics.forEach((t) => all.has(t.topic_id) || all.set(t.topic_id, { id: t.topic_id, title: t.title })));
  const candidates = [...all.values()].filter((t) => !mapped.has(t.id));

  return (
    <AppSheet open title={u.unit.code ? `${u.unit.code} · ${u.unit.title}` : u.unit.title} onClose={onClose}>
      {u.unit.keywords.length ? <p className="app-p app-muted">Includes: {u.unit.keywords.join(", ")}</p> : null}
      {u.weak ? <NoticeBanner tone="info" title="Weak unit">A topic here scored under 70% on quizzes. Revise it and take the topic check again.</NoticeBanner> : null}
      <section className="app-stack app-stack--sm">
        <h3 className="app-p" style={{ fontWeight: 700 }}>In your roadmap</h3>
        {u.topics.length === 0 ? <p className="app-p app-muted">No topic covers this unit yet.</p> : null}
        {u.topics.map((t) => (
          <TopicRow
            key={t.topic_id}
            title={t.title}
            meta={[t.status, t.mastery_score != null ? `${Math.round(t.mastery_score)}% mastery` : null, t.match === "manual" ? "linked by you" : null].filter(Boolean).join(" · ")}
            icon={t.status === "completed" ? "circle-check" : "book-open"}
            tone={t.band === "developing" ? "sun" : t.status === "completed" ? "sage" : "primary"}
            action={
              <div className="app-row" style={{ gap: 4 }}>
                <IconButton icon="chevron-right" label={`Open ${t.title}`} onClick={() => router.push(`/learn/${t.topic_id}`)} />
                <IconButton icon="x" label={`Unlink ${t.title}`} onClick={() => link.mutate({ topicId: t.topic_id, linked: false })} />
              </div>
            }
          />
        ))}
      </section>
      {candidates.length ? (
        <section className="app-stack app-stack--sm">
          <h3 className="app-p" style={{ fontWeight: 700 }}>Link a topic by hand</h3>
          {candidates.slice(0, 30).map((t) => (
            <TopicRow key={t.id} title={t.title} icon="link" tone="lilac"
              action={<Button size="sm" variant="secondary" loading={link.isPending && link.variables?.topicId === t.id} onClick={() => link.mutate({ topicId: t.id, linked: true })}>Link</Button>} />
          ))}
        </section>
      ) : null}
    </AppSheet>
  );
}

export default function SyllabusPage() {
  return (
    <Suspense>
      <SyllabusScreen />
    </Suspense>
  );
}
