"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Badge, Button, Callout, Card, Chip, Icon, Illustration, Input, NoticeBanner, OptionCard, PersonaTag, ProgressBar, Skeleton,
} from "@/components/ds";
import { useToast } from "@/components/providers/toast";
import { ErrorNotice } from "@/components/shell/states";
import { errorMessage } from "@/lib/api/errors";
import { qk } from "@/lib/api/queries";
import type { AskAnswer, StudyGuide, StudyNotes, StudyQuestion, StudySection } from "@/lib/api/types";
import { plural } from "@/lib/format";
import { mutations } from "@/lib/mutations";
import { MathText } from "@/components/math-text";
import { askSection, useMoreQuestions, useSectionWriter, useStudyProgress } from "./api";
import { LEVELS, QUICK_ASKS, pageRange, score } from "./logic";
import { answeredElsewhere, leadsWithExplanation } from "@/features/ask-sheet";
import { detectSmartContext, hasConfiguredProfileContext } from "@/features/learning-context/memory";
import { ProfileUpdateReminder } from "@/features/learning-context/profile-update-reminder";
import { useLearningMemory } from "@/features/learning-context/use-learning-memory";

const LETTERS = "ABCD";

/** Interactive notes for one document: a section switcher, the open section, and prev / next. */
export function StudyView({ guide, sectionId, onSection }: { guide: StudyGuide; sectionId: string; onSection: (id: string) => void }) {
  const docId = guide.document_id;
  const writer = useSectionWriter(docId, guide, sectionId);
  const progress = useStudyProgress(docId);
  const { profileContext } = useLearningMemory();
  const smartCtx = detectSmartContext({ profile: profileContext, fromDocumentTitle: guide.title });
  const hasContext = hasConfiguredProfileContext(profileContext);
  const idx = Math.max(0, guide.sections.findIndex((s) => s.id === sectionId));
  const section = guide.sections[idx];
  const revisedCount = guide.sections.filter((s) => guide.progress.revised.includes(s.id)).length;
  const sc = score(guide);
  const chips = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const row = chips.current;
    const el = row?.querySelector<HTMLElement>("[aria-pressed='true']");
    if (row && el) row.scrollTo({ left: el.offsetLeft - row.clientWidth / 2 + el.clientWidth / 2, behavior: "smooth" });
  }, [sectionId]);

  return (
    <div className="app-stack study">
      <ProfileUpdateReminder currentActivityTitle={guide.title} />
      <Card surface="outlined" padding="sm">
        <div className="app-stack app-stack--sm">
          {hasContext ? (
            <div className="app-row app-row--between" style={{ flexWrap: "wrap", gap: 6 }}>
              <Badge tone="competent" icon="sparkles">{["Personalised", smartCtx.contextBadge].filter(Boolean).join(" · ")}</Badge>
              <span className="app-caption app-muted">Memory synced</span>
            </div>
          ) : null}
          <ProgressBar
            value={guide.sections.length ? Math.round((100 * revisedCount) / guide.sections.length) : 0}
            label={`${revisedCount} of ${plural(guide.sections.length, "section")} revised`}
            showValue={false}
            tone="mastered"
          />
          <p className="app-caption app-muted app-p">
            {sc.answered ? `${sc.right} of ${plural(sc.answered, "practice question")} right` : "Answer the questions in each section to check yourself."}
          </p>
        </div>
      </Card>

      <div ref={chips} className="sp-scroll-x study-sections" role="group" aria-label="Sections">
        {guide.sections.map((s, i) => {
          const done = guide.progress.revised.includes(s.id);
          return (
            <Chip key={s.id} selected={s.id === section.id} icon={done ? "check" : undefined} onClick={() => onSection(s.id)} title={s.title}>
              {i + 1}. {s.title.length > 26 ? s.title.slice(0, 25) + "…" : s.title}
            </Chip>
          );
        })}
      </div>

      <SectionBody
        key={section.id}
        guide={guide}
        section={section}
        index={idx}
        writing={writer.writing(section.id)}
        error={writer.error}
        onRetry={writer.retry}
        onRewrite={() => writer.rewrite(section.id)}
        rewriting={writer.rewriting}
        revised={guide.progress.revised.includes(section.id)}
        onRevised={(done) => progress.mutate({ revised: { section_id: section.id, done } })}
        onAnswer={(question_id, choice) => progress.mutate({ answer: { question_id, choice } })}
      />

      <nav className="study-nav" aria-label="Sections">
        {idx > 0 ? (
          <Button variant="secondary" icon="chevron-left" onClick={() => onSection(guide.sections[idx - 1].id)}>Previous</Button>
        ) : <span />}
        {idx < guide.sections.length - 1 ? (
          <Button variant="secondary" iconEnd="chevron-right" onClick={() => onSection(guide.sections[idx + 1].id)}>Next section</Button>
        ) : null}
      </nav>
    </div>
  );
}

function SectionBody(props: {
  guide: StudyGuide; section: StudySection; index: number; writing: boolean; error: unknown; onRetry: () => void;
  onRewrite: () => void; rewriting: boolean; revised: boolean; onRevised: (done: boolean) => void; onAnswer: (q: string, choice: number) => void;
}) {
  const { guide, section, index } = props;
  const pages = pageRange(section.first_page, section.last_page);
  const head = (
    <header className="app-stack app-stack--sm">
      <span className="study-eyebrow">Section {index + 1} of {guide.sections.length}{pages ? ` · ${pages}` : ""}</span>
      <h2 className="sp-display study-title">{section.title}</h2>
    </header>
  );

  if (section.status !== "ready" || !section.notes) {
    return (
      <article className="app-stack" aria-busy={!props.error}>
        {head}
        {props.error ? (
          <ErrorNotice error={props.error} title="Couldn't write this section" onRetry={props.onRetry} />
        ) : (
          <>
            <Card surface="outlined" padding="sm">
              <div className="app-row" style={{ gap: 14 }}>
                <Illustration name="book" size={48} animated />
                <p className="app-p">Turning this part of your notes into key points and practice questions… This takes a few seconds.</p>
              </div>
            </Card>
            <Skeleton height={20} width="80%" />
            <Skeleton height={88} />
            <Skeleton height={120} />
          </>
        )}
      </article>
    );
  }
  return <ReadySection {...props} notes={section.notes} head={head} />;
}

function ReadySection(props: {
  guide: StudyGuide; section: StudySection; notes: StudyNotes; head: React.ReactNode; revised: boolean; rewriting: boolean;
  onRevised: (done: boolean) => void; onAnswer: (q: string, choice: number) => void; onRewrite: () => void;
}) {
  const { guide, section, notes } = props;
  const [recall, setRecall] = useState(false);
  const [shown, setShown] = useState<Set<string>>(new Set());
  const reveal = (k: string) => setShown((s) => new Set(s).add(k));
  const hidden = (k: string) => recall && !shown.has(k);
  const pg = (p?: number | null) => (p != null && guide.page_unit === "page" ? <span className="study-pref">p.{p}</span> : null);
  const hasRecall = notes.terms.length > 0 || notes.values.length > 0;

  return (
    <article className="app-stack study-section sp-enter">
      {props.head}
      <p className="study-summary"><MathText text={notes.summary} /></p>
      <div className="app-row" style={{ gap: 8, flexWrap: "wrap" }}>
        <Button size="sm" variant={props.revised ? "secondary" : "primary"} icon={props.revised ? "circle-check" : "check"} aria-pressed={props.revised} onClick={() => props.onRevised(!props.revised)}>
          {props.revised ? "Revised" : "Mark as revised"}
        </Button>
        {hasRecall ? (
          <Button size="sm" variant="secondary" icon={recall ? "eye" : "eye-off"} aria-pressed={recall} onClick={() => { setRecall(!recall); setShown(new Set()); }}>
            {recall ? "Show answers" : "Hide answers to test yourself"}
          </Button>
        ) : null}
      </div>

      {notes.key_points.length ? (
        <section className="app-stack app-stack--sm">
          <h3 className="study-h3">Key points</h3>
          <ul className="study-points">
            {notes.key_points.map((k, i) => (
              <li key={i}>
                <span>{k.exam_likely ? <mark className="study-mark"><MathText text={k.text} /></mark> : <MathText text={k.text} />}</span>
                {pg(k.page)}
              </li>
            ))}
          </ul>
          {notes.key_points.some((k) => k.exam_likely) ? (
            <p className="app-caption app-muted app-p"><mark className="study-mark">Highlighted</mark> points are the most likely to be tested.</p>
          ) : null}
        </section>
      ) : null}

      {notes.terms.length ? (
        <section className="app-stack app-stack--sm">
          <h3 className="study-h3">Key terms</h3>
          <dl className="study-terms">
            {notes.terms.map((t, i) => (
              <div key={i} className="study-term">
                <dt><span><MathText text={t.term} /></span>{pg(t.page)}</dt>
                <dd>{hidden(`t${i}`) ? <RevealButton onClick={() => reveal(`t${i}`)} /> : <MathText text={t.definition} />}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {notes.values.length ? (
        <section className="app-stack app-stack--sm">
          <h3 className="study-h3">Values to remember</h3>
          <div className="study-values" role="table" aria-label="Values to remember">
            {notes.values.map((v, i) => (
              <div key={i} role="row" className="study-value">
                <span role="rowheader" className="study-value__label"><MathText text={v.label} /></span>
                <strong role="cell" className="study-value__value">{hidden(`v${i}`) ? <RevealButton onClick={() => reveal(`v${i}`)} /> : <MathText text={v.value} />}</strong>
                <span role="cell" className="study-value__page">{pg(v.page)}</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {notes.steps.map((s, i) => (
        <section key={i} className="app-stack app-stack--sm">
          <h3 className="study-h3"><MathText text={s.title} /></h3>
          <ol className="study-steps">{s.steps.map((x, j) => <li key={j}><MathText text={x} /></li>)}</ol>
        </section>
      ))}

      {notes.traps.length ? (
        <Callout tone="mistake" title="Exam traps">
          <ul className="app-list">{notes.traps.map((t, i) => <li key={i}><MathText text={t} /></li>)}</ul>
        </Callout>
      ) : null}

      {notes.memory_hooks.length ? (
        <Callout tone="tip" title="Memory hooks" icon="lightbulb">
          <ul className="app-list">
            {notes.memory_hooks.map((h, i) => <li key={i}><strong><MathText text={h.hook} /></strong>{h.remember ? <span className="app-muted"> · <MathText text={h.remember} /></span> : null}</li>)}
          </ul>
        </Callout>
      ) : null}

      <CheckYourself guide={guide} section={section} questions={notes.questions} onAnswer={props.onAnswer} />
      <AskSection docId={guide.document_id} title={section.title} />

      <p className="app-caption app-muted app-p">
        Notes look wrong?{" "}
        <button type="button" className="study-link" disabled={props.rewriting} onClick={props.onRewrite}>
          {props.rewriting ? "Rewriting…" : "Rewrite this section"}
        </button>
      </p>
    </article>
  );
}

function RevealButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="study-reveal" onClick={onClick}>
      <Icon name="eye" size={14} /> Tap to reveal
    </button>
  );
}

function CheckYourself({ guide, section, questions, onAnswer }: {
  guide: StudyGuide; section: StudySection; questions: StudyQuestion[]; onAnswer: (q: string, choice: number) => void;
}) {
  const toast = useToast();
  const more = useMoreQuestions(guide.document_id);
  const [all, setAll] = useState(false);
  const list = all ? questions : questions.slice(0, 3);
  const answered = questions.filter((q) => guide.progress.answers[q.id] !== undefined);
  const right = answered.filter((q) => guide.progress.answers[q.id] === q.answer_index).length;

  return (
    <section className="app-stack" aria-labelledby={`check-${section.id}`}>
      <div className="app-row app-row--between">
        <h3 className="study-h3" id={`check-${section.id}`}>Check yourself</h3>
        {answered.length ? <Badge tone={right === answered.length ? "mastered" : "neutral"}>{right} / {answered.length} right</Badge> : null}
      </div>
      {list.map((q, i) => (
        <PracticeQuestion key={q.id} n={i + 1} q={q} chosen={guide.progress.answers[q.id]} onAnswer={(c) => onAnswer(q.id, c)} pageUnit={guide.page_unit} />
      ))}
      <div className="app-row" style={{ gap: 8, flexWrap: "wrap" }}>
        {questions.length > 3 ? (
          <Button size="sm" variant="ghost" icon={all ? "chevron-left" : "list"} onClick={() => setAll(!all)}>
            {all ? "Show fewer" : `Show all ${questions.length} questions`}
          </Button>
        ) : null}
        {questions.length < 15 ? (
          <Button
            size="sm"
            variant="secondary"
            icon="plus"
            loading={more.isPending}
            onClick={() =>
              more.mutate(section.id, {
                onSuccess: () => setAll(true),
                onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
              })
            }
          >
            {more.isPending ? "Writing questions…" : "3 more questions"}
          </Button>
        ) : null}
      </div>
    </section>
  );
}

function PracticeQuestion({ n, q, chosen, onAnswer, pageUnit }: {
  n: number; q: StudyQuestion; chosen: number | undefined; onAnswer: (choice: number) => void; pageUnit: string;
}) {
  const done = chosen !== undefined;
  const ok = chosen === q.answer_index;
  const [retry, setRetry] = useState(false);
  const show = done && !retry;
  return (
    <Card surface="outlined" padding="sm" className="study-q">
      <div className="app-stack app-stack--sm">
        <div className="app-row" style={{ gap: 8, flexWrap: "wrap" }}>
          <span className="study-eyebrow">Question {n}</span>
          <Badge tone="neutral">Level {q.level} · {LEVELS[q.level]}</Badge>
        </div>
        <p className="study-qtext"><MathText text={q.prompt} /></p>
        <div className="app-stack app-stack--sm" role="group" aria-label={`Answers for question ${n}`}>
          {q.options.map((o, i) => (
            <OptionCard
              key={i}
              letter={LETTERS[i]}
              state={!show ? "idle" : i === q.answer_index ? "correct" : i === chosen ? "incorrect" : "dimmed"}
              disabled={show}
              onClick={() => {
                setRetry(false);
                onAnswer(i);
              }}
            >
              <MathText text={o} />
            </OptionCard>
          ))}
        </div>
        {show ? (
          <div className={ok ? "study-fb" : "study-fb study-fb--no"} role="status">
            <strong>{ok ? "Correct." : `Not quite. The answer is ${LETTERS[q.answer_index]}.`}</strong> <MathText text={q.explanation} />
            {q.page != null && pageUnit === "page" ? <span className="study-pref"> (p.{q.page})</span> : null}
            {!ok ? (
              <div style={{ marginTop: 8 }}>
                <Button size="sm" variant="ghost" icon="rotate-ccw" onClick={() => setRetry(true)}>Try again</Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </Card>
  );
}

function AskSection({ docId, title }: { docId: string; title: string }) {
  const qc = useQueryClient();
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState<{ q: string; a: AskAnswer }[]>([]);
  const ask = useMutation({
    mutationFn: (q: string) => askSection(docId, title, q),
    onSuccess: (a, q) => {
      if (a.history_id) qc.invalidateQueries({ queryKey: qk.questions });
      setAsked((l) => [...l, { q, a }]);
      setQuestion("");
    },
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (q.length >= 2 && !ask.isPending) ask.mutate(q);
  }
  return (
    <section className="app-stack app-stack--sm">
      <h3 className="study-h3">Ask about this section</h3>
      <Card surface="outlined" padding="sm">
        <div className="app-stack app-stack--sm">
          {!asked.length ? <p className="app-caption app-muted app-p">Answers come from your note, with the page they came from.</p> : null}
          <div className="study-chips">
            {QUICK_ASKS.map((q) => (
              <Chip key={q} disabled={ask.isPending} onClick={() => ask.mutate(q)}>{q}</Chip>
            ))}
          </div>
          {asked.map(({ q, a }, i) => (
            <div key={i} className="app-stack app-stack--sm">
              <div style={{ justifySelf: "end" }}>
                <PersonaTag tone="primary" pointer="right">{q}</PersonaTag>
              </div>
              <div className="study-answer">
                {leadsWithExplanation(a) ? (
                  <>
                    <span className="app-caption app-muted" style={{ fontWeight: 600 }}>General explanation, not from your note</span>
                    <p className="app-p" style={{ whiteSpace: "pre-line" }}><MathText text={a.general_explanation} /></p>
                    <p className="app-caption app-muted app-p"><MathText text={a.answer} /></p>
                  </>
                ) : (
                  <p className="app-p" style={{ whiteSpace: "pre-line" }}><MathText text={a.answer} /></p>
                )}
                {a.citations.length ? (
                  <p className="app-caption app-muted app-p">
                    From your note: {a.citations.map((c) => (c.page_number != null && c.page_unit === "page" ? `p.${c.page_number}` : c.section ?? "")).filter(Boolean).join(", ") || "this section"}
                  </p>
                ) : null}
                {!a.grounded && !leadsWithExplanation(a) && !answeredElsewhere(a) ? <p className="app-caption app-muted app-p">{a.coverage_note ?? "Your note doesn't cover this."}{a.general_explanation ? <> In general: <MathText text={a.general_explanation} /></> : null}</p> : null}
              </div>
            </div>
          ))}
          {ask.isPending ? <p className="app-caption app-muted app-p">Thinking…</p> : null}
          {ask.error ? <NoticeBanner tone="error">{errorMessage(ask.error)}</NoticeBanner> : null}
          <form className="study-ask" onSubmit={submit}>
            <Input placeholder="Ask a question about this section" aria-label="Your question" value={question} onChange={(e) => setQuestion(e.target.value)} />
            <Button type="submit" icon="send" loading={ask.isPending} disabled={question.trim().length < 2}>Ask</Button>
          </form>
        </div>
      </Card>
    </section>
  );
}

/** Whole-note actions at the end of the reader: a graded quiz and flashcards from the same document. */
export function WholeNoteActions({ docId }: { docId: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const quiz = useMutation({
    mutationFn: () => mutations.quizFromDocuments([docId]),
    onSuccess: (a) => {
      qc.invalidateQueries({ queryKey: qk.assessments });
      router.push(`/quiz/${a.id}`);
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const cards = useMutation({
    mutationFn: () => mutations.generateCards({ document_id: docId, count: 8 }),
    onSuccess: (list) => {
      qc.invalidateQueries({ queryKey: ["flashcards"] });
      toast({ message: `${plural(list.length, "card")} added`, actionLabel: "Review", onAction: () => router.push("/review") });
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  return (
    <div className="app-row" style={{ gap: 8, flexWrap: "wrap" }}>
      <Button size="sm" variant="secondary" icon="circle-check" loading={quiz.isPending} onClick={() => quiz.mutate()}>Quiz on the whole note</Button>
      <Button size="sm" variant="secondary" icon="layers" loading={cards.isPending} onClick={() => cards.mutate()}>Make flashcards</Button>
    </div>
  );
}
