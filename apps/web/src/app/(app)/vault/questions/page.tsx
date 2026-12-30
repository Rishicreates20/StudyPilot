"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Card, EmptyState, Input, NoticeBanner, TopBar } from "@/components/ds";
import { MathText } from "@/components/math-text";
import { useToast } from "@/components/providers/toast";
import { Frame, Nav } from "@/components/shell/frame";
import { AppSheet } from "@/components/shell/sheet";
import { ErrorNotice, ScreenSkeleton } from "@/components/shell/states";
import { AnswerCard } from "@/features/answer-card";
import { errorMessage } from "@/lib/api/errors";
import { qk, useQuestion, useQuestions } from "@/lib/api/queries";
import type { PastQuestion } from "@/lib/api/types";
import { relativeTime } from "@/lib/format";
import { mutations } from "@/lib/mutations";

export default function PastQuestionsPage() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<PastQuestion | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  // Search once typing pauses, not on every key.
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 400);
    return () => clearTimeout(t);
  }, [text]);

  const list = useQuestions(q);
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const related = list.data?.pages[0]?.related ?? [];
  const off = list.data?.pages[0]?.enabled === false;
  const found = items.length + related.length;
  // Read out by screen readers, since results change below the search box while it keeps the focus.
  const status = !q || off || list.error ? "" : list.isPending ? "Searching" : found === 0 ? "No questions match" : `${found}${list.hasNextPage ? " or more" : ""} ${found === 1 && !list.hasNextPage ? "question" : "questions"} found`;

  return (
    <Frame>
      <TopBar title="Past questions" onBack={() => router.push("/vault")} backLabel="Back to Vault" />
      {off ? null : (
        <div style={{ padding: "0 16px 12px" }}>
          <Input icon="search" placeholder="Search your questions and answers" aria-label="Search past questions" value={text} maxLength={200} onChange={(e) => setText(e.target.value)} />
        </div>
      )}
      <p className="app-sr" role="status">{status}</p>
      <main className="app-main app-main--tight" style={{ paddingTop: 0 }}>
        {list.isPending ? (
          <ScreenSkeleton hero={false} />
        ) : list.error && !list.data ? (
          <ErrorNotice error={list.error} title="Couldn't load your questions" onRetry={() => list.refetch()} />
        ) : off ? (
          <EmptyState icon="clock" title="Not switched on yet" description="Your AI questions will be saved here soon." animated={false} />
        ) : found === 0 ? (
          q ? (
            <EmptyState icon="search" title="Nothing matches" description={`No past question matches “${q}”.`} animated={false} />
          ) : (
            <EmptyState icon="clock" title="No questions yet" description="Ask about a lesson or your notes, and the question and its answer are kept here." actionLabel="Open your Vault" onAction={() => router.push("/vault")} animated={false} />
          )
        ) : (
          <>
            {items.map((p) => <QuestionCard key={p.id} item={p} onOpen={() => setOpen(p)} />)}
            {list.hasNextPage ? (
              <Button variant="secondary" fullWidth loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>Show older questions</Button>
            ) : null}
            {related.length ? (
              <>
                <h2 className="sp-display app-h2">Similar questions</h2>
                {related.map((p) => <QuestionCard key={p.id} item={p} onOpen={() => setOpen(p)} />)}
              </>
            ) : null}
            {list.error ? <ErrorNotice error={list.error} onRetry={() => list.fetchNextPage()} /> : null}
            {q ? null : confirmClear ? (
              <ClearAll onDone={() => setConfirmClear(false)} />
            ) : (
              <Button variant="ghost" fullWidth onClick={() => setConfirmClear(true)}>Delete all questions</Button>
            )}
          </>
        )}
      </main>
      <Nav />
      {open ? <QuestionSheet item={open} onClose={() => setOpen(null)} /> : null}
    </Frame>
  );
}

function QuestionCard({ item, onOpen }: { item: PastQuestion; onOpen: () => void }) {
  const about = item.section ?? item.topic_title ?? item.sources[0];
  return (
    <Card surface="outlined" padding="sm">
      <button type="button" className="app-question" onClick={onOpen}>
        <span className="app-question__q"><MathText text={item.question} /></span>
        <span className="app-caption app-muted app-question__a"><MathText text={item.answer_preview} /></span>
        <span className="app-caption app-muted">{[relativeTime(item.created_at), about].filter(Boolean).join(" · ")}</span>
      </button>
    </Card>
  );
}

function QuestionSheet({ item, onClose }: { item: PastQuestion; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const full = useQuestion(item.id);
  const [confirming, setConfirming] = useState(false);
  const remove = useMutation({
    mutationFn: () => mutations.deleteQuestion(item.id),
    onSuccess: () => {
      onClose();
      qc.removeQueries({ queryKey: qk.question(item.id) });
      qc.invalidateQueries({ queryKey: qk.questions });
      toast("Question deleted");
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  return (
    <AppSheet open title="Your question" onClose={onClose}>
      <p className="app-p" style={{ fontWeight: 600 }}><MathText text={item.question} /></p>
      {full.isPending ? (
        <ScreenSkeleton hero={false} rows={1} />
      ) : full.error ? (
        <ErrorNotice error={full.error} title="Couldn't open this answer" onRetry={() => full.refetch()} />
      ) : (
        <AnswerCard answer={full.data.answer} />
      )}
      {confirming ? (
        <NoticeBanner tone="error" title="Delete this question?">
          <div className="app-stack app-stack--sm">
            <span>The question and its answer are removed for good.</span>
            <div className="app-row" style={{ gap: 8 }}>
              <Button size="sm" variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>Delete</Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>Keep it</Button>
            </div>
          </div>
        </NoticeBanner>
      ) : (
        <Button variant="ghost" fullWidth icon="trash-2" onClick={() => setConfirming(true)}>Delete this question</Button>
      )}
    </AppSheet>
  );
}

function ClearAll({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const clear = useMutation({
    mutationFn: () => mutations.clearQuestions(),
    onSuccess: () => {
      onDone();
      qc.removeQueries({ queryKey: ["questions", "one"] });
      qc.invalidateQueries({ queryKey: qk.questions });
      toast("Past questions deleted");
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  return (
    <NoticeBanner tone="error" title="Delete all past questions?">
      <div className="app-stack app-stack--sm">
        <span>Every question and answer is removed for good. Your notes and lessons stay.</span>
        <div className="app-row" style={{ gap: 8 }}>
          <Button size="sm" variant="danger" loading={clear.isPending} onClick={() => clear.mutate()}>Delete all</Button>
          <Button size="sm" variant="ghost" onClick={onDone}>Keep them</Button>
        </div>
      </div>
    </NoticeBanner>
  );
}
