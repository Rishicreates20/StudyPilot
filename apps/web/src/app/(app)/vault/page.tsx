"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Button, Chip, EmptyState, IconButton, Input, MasteryBadge, NoticeBanner, SourceCard, Switch, TopBar, TopicRow,
} from "@/components/ds";
import { useToast } from "@/components/providers/toast";
import { useDesktopShell } from "@/components/shell/desktop";
import { Frame, Nav } from "@/components/shell/frame";
import { AppSheet } from "@/components/shell/sheet";
import { ErrorNotice, SourceSkeletons } from "@/components/shell/states";
import { AddSourceSheet } from "@/features/add-source-sheet";
import { QUICK_ASKS } from "@/features/study-notes/logic";
import { VAULT_ASKS } from "@/features/tutor/asks";
import { Tutor } from "@/features/tutor/tutor";
import { isLinkOnly, isReadable, matchesFilter, readingNote, sourceCardProps, type Filter } from "@/features/sources";
import { PlacePicker, placeLabel, useGoalTopics } from "@/features/place-picker";
import { downloadParts } from "@/features/upload";
import { api, unwrap } from "@/lib/api/client";
import { errorMessage, isApiError } from "@/lib/api/errors";
import { qk, useAssessments, useDocuments } from "@/lib/api/queries";
import type { DocumentItem } from "@/lib/api/types";
import { plural, relativeTime } from "@/lib/format";
import { isDemo } from "@/lib/env";
import { useLowData } from "@/lib/low-data";
import { mutations } from "@/lib/mutations";

const FILTERS: [Filter, string][] = [
  ["all", "All"],
  ["notes", "Notes"],
  ["quizzes", "Quizzes"],
  ["sources", "Videos & links"],
  ["assignments", "Assignments"],
];
const EMPTY_KIND: Record<Filter, "notes" | "quizzes" | "sources" | "assignments" | undefined> = {
  all: undefined, notes: "notes", quizzes: "quizzes", sources: "sources", assignments: "assignments",
};

export default function VaultPage() {
  const router = useRouter();
  const docs = useDocuments({ poll: true });
  const quizzes = useAssessments();
  const places = useGoalTopics();
  const lowData = useLowData();
  const desktop = useDesktopShell(); // Its sidebar has the profile, so Add source moves up to the title bar.
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [addKind, setAddKind] = useState<"notes" | "link" | "assignment">("notes");
  const [openDoc, setOpenDoc] = useState<DocumentItem | null>(null);
  const [askDoc, setAskDoc] = useState(false);

  const needle = q.trim().toLowerCase();
  const docList = useMemo(
    () => (docs.data ?? []).filter((d) => matchesFilter(d, filter) && (!needle || d.title.toLowerCase().includes(needle))),
    [docs.data, filter, needle],
  );
  const quizList = useMemo(
    () => (filter === "all" || filter === "quizzes" ? (quizzes.data ?? []).filter((a) => !needle || a.title.toLowerCase().includes(needle)) : []),
    [quizzes.data, filter, needle],
  );
  const loading = docs.isPending || (filter === "quizzes" && quizzes.isPending);
  const hasReady = docs.data?.some(isReadable);

  function openAdd(kind: "notes" | "link" | "assignment") {
    setAddKind(kind);
    setAddOpen(true);
  }

  const addSource = () => openAdd(filter === "sources" ? "link" : filter === "assignments" ? "assignment" : "notes");

  return (
    <Frame>
      <TopBar
        title="Vault"
        onBack={() => router.push("/today")}
        backLabel="Back to Today"
        actions={
          <div className="app-row" style={{ gap: 8 }}>
            {desktop ? (
              <Button icon="plus" onClick={addSource}>Add source</Button>
            ) : (
              <IconButton icon="user" label="Profile and settings" variant="secondary" onClick={() => router.push("/profile")} />
            )}
          </div>
        }
      />
      <div className="app-tools">
        <Input icon="search" placeholder="Search notes, quizzes and links" aria-label="Search library" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="sp-scroll-x" role="group" aria-label="Filter">
          {FILTERS.map(([id, label]) => (
            <Chip key={id} selected={filter === id} onClick={() => setFilter(id)}>
              {label}
            </Chip>
          ))}
        </div>
      </div>
      <main className="app-main app-main--tight" style={{ paddingTop: 0 }}>
        {isDemo ? null : (
          <TopicRow
            title="Playlists"
            meta="Lectures, reading, practice and revision in your order"
            icon="list-video"
            tone="lilac"
            action={<IconButton icon="chevron-right" label="Open playlists" onClick={() => router.push("/playlists")} />}
          />
        )}
        {isDemo ? null : (
          <TopicRow
            title="Past questions"
            meta="Everything you asked the AI, with its answers"
            icon="clock"
            tone="sun"
            action={<IconButton icon="chevron-right" label="Open past questions" onClick={() => router.push("/vault/questions")} />}
          />
        )}
        {docs.error ? <ErrorNotice error={docs.error} title="Couldn't load your library" onRetry={() => docs.refetch()} /> : null}
        {loading ? (
          <SourceSkeletons count={3} type={filter === "quizzes" ? "quiz" : filter === "assignments" ? "assignment" : filter === "sources" ? "link" : "note"} />
        ) : docList.length + quizList.length === 0 ? (
          needle ? (
            <EmptyState icon="search" title="Nothing matches" description={`No ${filter === "all" ? "items" : FILTERS.find((f) => f[0] === filter)![1].toLowerCase()} match “${q}”.`} animated={false} />
          ) : filter === "all" ? (
            <EmptyState kind="notes" onAction={() => openAdd("notes")} />
          ) : (
            <EmptyState
              kind={EMPTY_KIND[filter]}
              onAction={() => (filter === "quizzes" ? router.push("/today") : openAdd(filter === "sources" ? "link" : filter === "assignments" ? "assignment" : "notes"))}
            />
          )
        ) : (
          <div className="app-sources">
            {docList.map((d) => (
              <SourceCard
                key={d.id}
                {...sourceCardProps(d, { thumbnails: !lowData.on })}
                title={d.title}
                detail={sourceCardProps(d).detail ?? [relativeTime(d.created_at), placeLabel(places, d)].filter(Boolean).join(" · ")}
                onClick={() => setOpenDoc(d)}
              />
            ))}
            {quizList.map((a) => (
              <SourceCard
                key={a.id}
                type="quiz"
                title={a.title}
                meta={plural(a.question_count, "question")}
                detail={a.attempts ? `${plural(a.attempts ?? 0, "attempt")}` : "Not taken yet"}
                action={a.best_score != null ? <MasteryBadge score={Math.round(a.best_score)} band={a.best_score <= 0 ? "developing" : undefined} /> : undefined}
                onClick={() => router.push(`/quiz/${a.id}`)}
              />
            ))}
          </div>
        )}
      </main>
      <div className="app-thumb">
        {hasReady ? <Tutor place="vault" covered={askDoc} about="Everything in your Vault" suggestions={VAULT_ASKS} placeholder="Ask about your notes" /> : null}
        {desktop ? null : <Button size="lg" fullWidth icon="plus" onClick={addSource}>Add source</Button>}
      </div>
      <Nav />
      <AddSourceSheet key={addKind + String(addOpen)} open={addOpen} initialKind={addKind} onClose={() => setAddOpen(false)} />
      {openDoc ? <DocumentSheet doc={docs.data?.find((d) => d.id === openDoc.id) ?? openDoc} ask={askDoc} setAsk={setAskDoc} onClose={() => { setOpenDoc(null); setAskDoc(false); }} /> : null}
    </Frame>
  );
}

function DocumentSheet({ doc, ask, setAsk, onClose }: { doc: DocumentItem; ask: boolean; setAsk: (on: boolean) => void; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const lowData = useLowData();
  const props = sourceCardProps(doc, { thumbnails: !lowData.on });
  const ready = isReadable(doc);
  const linkOnly = isLinkOnly(doc);
  const refresh = () => qc.invalidateQueries({ queryKey: qk.documents });

  const retry = useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/documents/{document_id}/retry", { params: { path: { document_id: doc.id } } })),
    onSuccess: () => {
      refresh();
      toast("Trying again");
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const remove = useMutation({
    mutationFn: () => unwrap(api.DELETE("/api/v1/documents/{document_id}", { params: { path: { document_id: doc.id } } })),
    onSuccess: () => {
      refresh();
      toast("Deleted");
      onClose();
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const setDone = useMutation({
    mutationFn: (done: boolean) => unwrap(api.PATCH("/api/v1/documents/{document_id}", { params: { path: { document_id: doc.id } }, body: { assignment_done: done } })),
    onSuccess: (d) => {
      refresh();
      toast(d.assignment_done ? "Marked as done" : "Marked as not done");
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const move = useMutation({
    // A topic brings its goal, so only one of the two is sent.
    mutationFn: (p: { goal_id: string | null; topic_id: string | null }) =>
      unwrap(api.PATCH("/api/v1/documents/{document_id}", { params: { path: { document_id: doc.id } }, body: p.topic_id ? { topic_id: p.topic_id } : { goal_id: p.goal_id } })),
    onSuccess: () => {
      refresh();
      toast("Moved");
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const download = useMutation({
    mutationFn: async () => {
      const d = await unwrap(api.GET("/api/v1/documents/{document_id}/download", { params: { path: { document_id: doc.id } } }));
      if (!d.parts?.length) return window.open(d.url, "_blank", "noopener");
      // Big files are stored in parts: join them into one file in the browser.
      const href = URL.createObjectURL(await downloadParts(d.parts));
      const a = Object.assign(document.createElement("a"), { href, download: doc.filename ?? doc.title });
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 60_000);
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const quiz = useMutation({
    mutationFn: () => mutations.quizFromDocuments([doc.id]),
    onSuccess: (a) => {
      qc.invalidateQueries({ queryKey: qk.assessments });
      router.push(`/quiz/${a.id}`);
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const planFromNotes = () => router.push(`/onboarding?new=1&doc=${doc.id}&title=${encodeURIComponent(doc.title)}`);
  const cards = useMutation({
    mutationFn: () => mutations.generateCards({ document_id: doc.id, count: 8 }),
    onSuccess: (list) => {
      qc.invalidateQueries({ queryKey: ["flashcards"] });
      toast({ message: `${plural(list.length, "card")} added`, actionLabel: "Review", onAction: () => router.push("/review") });
    },
    onError: (e) => toast({ tone: isApiError(e, "NO_NEW_CARDS") ? "info" : "error", message: errorMessage(e) }),
  });

  return (
    <>
      <AppSheet open={!ask} title={doc.title} onClose={onClose}>
        <SourceCard {...props} title={doc.title} detail={props.detail ?? `Added ${relativeTime(doc.created_at).toLowerCase()}`} />
        {doc.status === "failed" ? (
          <NoticeBanner tone="error" title="We couldn't read this">
            {doc.failure_message ?? "The file may be scanned, locked or empty."}
          </NoticeBanner>
        ) : linkOnly ? (
          <NoticeBanner tone="info">{doc.failure_message ?? "We saved this as a link."} You can still open it, but we can&apos;t make quizzes or answers from it.</NoticeBanner>
        ) : doc.status === "partial" ? (
          <NoticeBanner tone="info">We could only read part of this file. Answers may miss some pages.</NoticeBanner>
        ) : !ready ? (
          <NoticeBanner tone="info">{readingNote(doc.metadata)}</NoticeBanner>
        ) : (
          <p className="app-p app-muted">{plural(doc.chunk_count, "passage")} indexed{doc.page_count ? ` from ${plural(doc.page_count, "page")}` : ""}. Study it as interactive notes with key points, practice questions and Q&amp;A.</p>
        )}
        {doc.kind === "assignment" ? (
          <Switch label="Done" description={doc.due_date ? props.statusLabel : undefined} checked={doc.assignment_done} disabled={setDone.isPending} onChange={(on) => setDone.mutate(on)} />
        ) : null}
        <PlacePicker value={move.isPending ? move.variables : doc} disabled={move.isPending} onChange={(p) => move.mutate(p)} />
        {confirm ? (
          <NoticeBanner tone="error" title="Delete this source?">
            <div className="app-stack app-stack--sm">
              <span>It&apos;s removed from your Vault and won&apos;t be used in answers or lessons. Past questions keep the passages they quoted until you delete them.</span>
              <div className="app-row" style={{ gap: 8 }}>
                <Button size="sm" variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>Delete</Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>Keep it</Button>
              </div>
            </div>
          </NoticeBanner>
        ) : (
          <div className="app-stack app-stack--sm">
            {ready ? <Button fullWidth icon="book-open" onClick={() => router.push(`/vault/${doc.id}`)}>Study these notes</Button> : null}
            {ready && doc.kind !== "assignment" ? <Button fullWidth variant="secondary" icon="map" onClick={planFromNotes}>Make a study plan from this</Button> : null}
            {ready ? <Button fullWidth variant="secondary" icon="circle-check" loading={quiz.isPending} onClick={() => quiz.mutate()}>Quiz me on this</Button> : null}
            {ready ? <Button fullWidth variant="secondary" icon="message-square" onClick={() => setAsk(true)}>Ask about this</Button> : null}
            {ready ? <Button fullWidth variant="secondary" icon="layers" loading={cards.isPending} onClick={() => cards.mutate()}>Make flashcards</Button> : null}
            {doc.status === "failed" || linkOnly ? <Button fullWidth variant="secondary" icon="refresh-cw" loading={retry.isPending} onClick={() => retry.mutate()}>Try again</Button> : null}
            {doc.external_url ? (
              <Button fullWidth variant="secondary" icon="globe" onClick={() => window.open(doc.external_url!, "_blank", "noopener")}>Open link</Button>
            ) : doc.filename ? (
              <Button fullWidth variant="secondary" icon="download" loading={download.isPending} onClick={() => download.mutate()}>Download</Button>
            ) : null}
            <Button fullWidth variant="ghost" onClick={() => setConfirm(true)}>Delete</Button>
          </div>
        )}
      </AppSheet>
      {ask ? <Tutor place={{ documentId: doc.id }} about={doc.title} suggestions={QUICK_ASKS} dock={false} onClose={() => setAsk(false)} /> : null}
    </>
  );
}
