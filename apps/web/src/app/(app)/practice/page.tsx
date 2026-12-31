"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Card, Chip, Icon, NoticeBanner, ProgressBar, TopBar } from "@/components/ds";
import { Frame, Nav } from "@/components/shell/frame";
import { ErrorNotice, ScreenSkeleton } from "@/components/shell/states";
import { usePractice } from "@/lib/api/queries";
import type { PracticeProblemSummary } from "@/lib/api/types";
import { DIFFICULTY } from "@/features/practice/verdict";
import { JudgeOfflineNotice } from "@/features/practice/offline-notice";
import { useLeaveIfPracticeOff } from "@/features/practice/switched-off";

type Filter = "all" | "easy" | "medium" | "todo";

export default function PracticePage() {
  const router = useRouter();
  const practice = usePractice();
  const off = useLeaveIfPracticeOff(practice.error);
  const [filter, setFilter] = useState<Filter>("all");
  const d = practice.data;
  const shown = useMemo(() => (d?.problems ?? []).filter((p) =>
    filter === "all" ? true : filter === "todo" ? !p.solved : p.difficulty === filter), [d, filter]);

  return (
    <Frame>
      <TopBar title="Coding practice" onBack={() => router.push("/today")} backLabel="Back to Today" />
      <main className="app-main">
        {practice.isPending || off ? (
          <ScreenSkeleton rows={5} />
        ) : practice.error ? (
          <ErrorNotice error={practice.error} title="Couldn't load practice" onRetry={() => practice.refetch()} />
        ) : d ? (
          <>
            <Card surface="outlined">
              <div className="app-stack app-stack--sm">
                <div className="app-row app-row--between">
                  <strong>{d.solved} of {d.total} solved</strong>
                  <span className="app-caption app-muted">Python 3 · C++17 · C</span>
                </div>
                <ProgressBar value={d.total ? (d.solved / d.total) * 100 : 0} thin showValue={false} tone="mastered" />
                <p className="app-caption app-muted">
                  Each problem is checked on its samples and on hidden tests, the way placement coding rounds are.
                  {d.suggestion.suggested && d.suggestion.reason ? ` Suggested because your profile says ${d.suggestion.reason}.` : ""}
                </p>
              </div>
            </Card>
            {!d.judge_online ? <JudgeOfflineNotice /> : null}
            {!d.suggestion.suggested ? (
              <NoticeBanner tone="info" title="Made for computer science learners">
                These problems are aimed at CSE, IT and other coding courses. Add your course under Profile to get them
                suggested on Today.
              </NoticeBanner>
            ) : null}
            <div className="sp-scroll-x" role="group" aria-label="Filter problems">
              {(["all", "todo", "easy", "medium"] as Filter[]).map((f) => (
                <Chip key={f} selected={filter === f} onClick={() => setFilter(f)}>
                  {f === "all" ? "All" : f === "todo" ? "Not solved" : DIFFICULTY[f].label}
                </Chip>
              ))}
            </div>
            <ul className="practice-list" aria-label="Problems">
              {shown.map((p) => <ProblemRow key={p.slug} p={p} />)}
            </ul>
            {!shown.length ? <p className="app-p app-muted">Nothing here. Every problem in this list is solved.</p> : null}
          </>
        ) : null}
      </main>
      <Nav />
    </Frame>
  );
}

function ProblemRow({ p }: { p: PracticeProblemSummary }) {
  const router = useRouter();
  const diff = DIFFICULTY[p.difficulty];
  return (
    <li>
      <Card surface="outlined" padding="sm">
        <div className="app-row" style={{ gap: 12 }}>
          <span className="practice-tick" data-solved={p.solved ? "true" : undefined} aria-hidden="true">
            <Icon name={p.solved ? "check" : "code"} size={16} strokeWidth={p.solved ? 2.5 : 1.75} />
          </span>
          <div className="app-stack app-stack--sm" style={{ flex: 1, minWidth: 0 }}>
            <strong>{p.title}</strong>
            <div className="app-row" style={{ gap: 6, flexWrap: "wrap" }}>
              <Badge tone={diff.tone}>{diff.label}</Badge>
              {p.topics.map((t) => <span key={t} className="app-caption app-muted">{t}</span>)}
              {p.solved ? <span className="app-caption app-ok">Solved</span> : p.attempted ? <span className="app-caption app-muted">Tried</span> : null}
            </div>
          </div>
          <Button size="sm" variant={p.solved ? "secondary" : "primary"} onClick={() => router.push(`/practice/${p.slug}`)}>
            {p.solved ? "Open" : p.attempted ? "Continue" : "Solve"}
          </Button>
        </div>
      </Card>
    </li>
  );
}
