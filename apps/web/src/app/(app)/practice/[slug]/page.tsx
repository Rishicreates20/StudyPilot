"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Badge, Button, Card, CodeBlock, Confetti, Input, NoticeBanner, SegmentedControl, TopBar } from "@/components/ds";
import { useToast } from "@/components/providers/toast";
import { Frame } from "@/components/shell/frame";
import { ErrorNotice, ScreenSkeleton } from "@/components/shell/states";
import { errorMessage, isApiError } from "@/lib/api/errors";
import { usePracticeProblem } from "@/lib/api/queries";
import type { PracticeLanguage, PracticeProblem, PracticeResult } from "@/lib/api/types";
import { mutations } from "@/lib/mutations";
import { CodeEditor } from "@/features/practice/editor";
import { initialSource, preferredLanguage, saveDraft, setPreferredLanguage } from "@/features/practice/drafts";
import { JudgeOfflineNotice } from "@/features/practice/offline-notice";
import { useLeaveIfPracticeOff } from "@/features/practice/switched-off";
import { DIFFICULTY, LANGUAGE_LABELS, verdictInfo } from "@/features/practice/verdict";

export default function PracticeProblemPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const problem = usePracticeProblem(slug);
  const off = useLeaveIfPracticeOff(problem.error);
  return (
    <Frame>
      <TopBar title={problem.data?.title ?? "Practice"} onBack={() => router.push("/practice")} backLabel="All problems" />
      <main className="app-main">
        {problem.isPending || off ? (
          <ScreenSkeleton rows={4} />
        ) : problem.error ? (
          <ErrorNotice error={problem.error} title="Couldn't open this problem" onRetry={() => problem.refetch()} />
        ) : problem.data ? (
          <Solver key={problem.data.slug} p={problem.data} />
        ) : null}
      </main>
    </Frame>
  );
}

function Solver({ p }: { p: PracticeProblem }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [language, setLanguage] = useState<PracticeLanguage>(() => (p.last_attempt?.language as PracticeLanguage) ?? "py");
  const [source, setSource] = useState("");
  const [ready, setReady] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [customInput, setCustomInput] = useState("");
  const [result, setResult] = useState<{ kind: "run" | "submit"; r: PracticeResult } | null>(null);
  const [offline, setOffline] = useState(!p.judge_online);
  const [celebrate, setCelebrate] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);

  // Drafts live in this browser's storage, so they're read after mount, once per problem (a refetch mustn't
  // swap the code or the language under the learner).
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    const lang = (p.last_attempt?.language as PracticeLanguage | undefined) ?? preferredLanguage();
    setLanguage(lang);
    setSource(initialSource(p.slug, lang, p.starter_code, p.last_attempt));
    setReady(true);
  }, [p.slug, p.starter_code, p.last_attempt]);

  function edit(v: string) {
    setSource(v);
    saveDraft(p.slug, language, v);
  }

  function switchLanguage(next: PracticeLanguage) {
    if (next === language) return;
    setLanguage(next);
    setPreferredLanguage(next);
    setSource(initialSource(p.slug, next, p.starter_code, p.last_attempt));
    setResult(null);
  }

  function failed(e: unknown) {
    if (isApiError(e, "JUDGE_OFFLINE") || isApiError(e, "JUDGE_UNAVAILABLE")) setOffline(true);
    toast({ tone: "error", message: errorMessage(e) });
  }

  function shown(kind: "run" | "submit", r: PracticeResult) {
    setOffline(false);
    setResult({ kind, r });
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  }

  const run = useMutation({
    mutationFn: () => mutations.runPractice(p.slug, language, source, customOpen ? customInput : null),
    onSuccess: (r) => shown("run", r),
    onError: failed,
  });
  const submit = useMutation({
    mutationFn: () => mutations.submitPractice(p.slug, language, source),
    onSuccess: (r) => {
      shown("submit", r);
      if (r.verdict === "AC" && !p.solved) setCelebrate(true);
      qc.invalidateQueries({ queryKey: ["practice"] });
    },
    onError: failed,
  });
  const busy = run.isPending || submit.isPending;
  const diff = DIFFICULTY[p.difficulty];

  return (
    <div className="practice-solver">
      {celebrate ? <Confetti /> : null}
      <section className="app-stack practice-solver__problem" aria-label="Problem">
        <div className="app-row" style={{ gap: 6, flexWrap: "wrap" }}>
          <Badge tone={diff.tone}>{diff.label}</Badge>
          {p.topics.map((t) => <Badge key={t} tone="neutral">{t}</Badge>)}
          {p.solved ? <Badge tone="mastered" icon="check">Solved</Badge> : null}
        </div>
        <p className="app-p">{p.statement}</p>
        <Section title="Input">{p.input_format}</Section>
        <Section title="Output">{p.output_format}</Section>
        <Section title="Limits">{p.constraints} Each test has 2 seconds and 256 MB.</Section>
        {p.samples.map((s, i) => (
          <div key={i} className="practice-sample">
            <SampleBox title={`Sample ${i + 1} input`} text={s.input} />
            <SampleBox title="Expected output" text={s.output} />
          </div>
        ))}
        {p.hint ? (
          <details className="practice-hint">
            <summary>Show a hint</summary>
            <p className="app-p">{p.hint}</p>
          </details>
        ) : null}
      </section>

      <section className="app-stack practice-solver__code" aria-label="Your solution">
        {offline ? <JudgeOfflineNotice /> : null}
        <SegmentedControl
          label="Language"
          value={language}
          onChange={(v) => switchLanguage(v as PracticeLanguage)}
          options={(["py", "cpp", "c"] as PracticeLanguage[]).map((l) => ({ value: l, label: LANGUAGE_LABELS[l] }))}
        />
        <CodeEditor value={ready ? source : ""} onChange={edit} label={`Your ${LANGUAGE_LABELS[language]} code`} disabled={!ready} />
        <div className="app-row" style={{ gap: 8, flexWrap: "wrap" }}>
          <Button variant="secondary" icon="play" loading={run.isPending} disabled={busy || offline || !source.trim()} onClick={() => run.mutate()}>
            {customOpen ? "Run my input" : "Run samples"}
          </Button>
          <Button icon="send" loading={submit.isPending} disabled={busy || offline || !source.trim()} onClick={() => submit.mutate()}>
            Submit
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setCustomOpen((o) => !o)} aria-expanded={customOpen}>
            {customOpen ? "Use the samples" : "Try my own input"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon="rotate-ccw"
            onClick={() => edit(p.starter_code[language] ?? "")}
          >
            Reset code
          </Button>
        </div>
        {customOpen ? (
          <Input multiline rows={4} label="Your input" value={customInput} onChange={(e) => setCustomInput(e.target.value)} hint="Runs your code on this input. Nothing is compared." />
        ) : null}
        <div ref={resultRef} aria-live="polite">
          {result ? <ResultView kind={result.kind} r={result.r} /> : null}
        </div>
        <p className="app-caption app-muted">Submit runs {p.test_count} tests: the samples and {p.test_count - p.samples.length} hidden ones. Your code is saved on this device as you type.</p>
      </section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="app-stack app-stack--sm">
      <h2 className="practice-h">{title}</h2>
      <p className="app-p">{children}</p>
    </div>
  );
}

function SampleBox({ title, text }: { title: string; text: string }) {
  return (
    <div className="app-stack app-stack--sm" style={{ minWidth: 0 }}>
      <span className="practice-h">{title}</span>
      <pre className="practice-pre">{text.trimEnd() || " "}</pre>
    </div>
  );
}

function ResultView({ kind, r }: { kind: "run" | "submit"; r: PracticeResult }) {
  const v = verdictInfo(r.verdict);
  const custom = kind === "run" && r.total === 1 && r.cases[0]?.expected == null;
  return (
    <Card surface="outlined">
      <div className="app-stack">
        <div className="app-row app-row--between" style={{ flexWrap: "wrap", rowGap: 6 }}>
          <Badge tone={custom && r.verdict === "AC" ? "neutral" : v.tone} icon={r.verdict === "AC" && !custom ? "check" : undefined}>
            {custom && r.verdict === "AC" ? "Ran" : v.label}
          </Badge>
          {!custom && r.verdict !== "CE" ? (
            <span className="app-caption app-muted">{r.passed} of {r.total} {kind === "run" ? "samples" : "tests"} passed</span>
          ) : null}
        </div>
        <p className="app-p">{kind === "submit" && r.verdict === "AC" ? `Well done. ${r.message}` : r.message}</p>
        {r.compile_output ? <CodeBlock language="Compiler" code={r.compile_output} /> : null}
        {r.cases.map((c) => c.sample ? (
          <details key={c.index} className="practice-case" open={!c.passed || custom}>
            <summary>
              <Badge tone={custom ? "neutral" : verdictInfo(c.verdict).tone}>{custom ? "Output" : `${c.passed ? "Passed" : verdictInfo(c.verdict).label}`}</Badge>
              <span className="app-caption app-muted">{custom ? "Your input" : `Sample ${c.index + 1}`}{c.cpu_ms != null ? ` · ${c.cpu_ms} ms` : ""}</span>
            </summary>
            <div className="practice-sample">
              <SampleBox title="Input" text={c.input ?? ""} />
              {c.expected != null ? <SampleBox title="Expected" text={c.expected} /> : null}
              <SampleBox title="Your output" text={c.stdout ?? ""} />
            </div>
            {c.stderr ? <SampleBox title="Errors" text={c.stderr} /> : null}
          </details>
        ) : (
          <div key={c.index} className="app-row" style={{ gap: 8 }}>
            <Badge tone={verdictInfo(c.verdict).tone}>{c.passed ? "Passed" : verdictInfo(c.verdict).label}</Badge>
            <span className="app-caption app-muted">Hidden test {c.index + 1}{c.cpu_ms != null ? ` · ${c.cpu_ms} ms` : ""}</span>
          </div>
        ))}
        {kind === "submit" && r.verdict !== "AC" && r.verdict !== "CE" ? (
          <NoticeBanner tone="info">Hidden tests don&apos;t show their input. Think about edge cases: the smallest input, equal values, negative numbers and the largest sizes.</NoticeBanner>
        ) : null}
      </div>
    </Card>
  );
}
