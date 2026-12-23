"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Button, Callout, Card, Confetti, CountUp, EmptyState, Icon, Illustration, Input, MasteryBadge,
  NoticeBanner, OptionCard, ProgressRing, Sheet, StepProgress, TopBar,
} from "@/components/ds";
import { MathText } from "@/components/math-text";
import { useToast } from "@/components/providers/toast";
import { Frame } from "@/components/shell/frame";
import { ErrorNotice, ScreenSkeleton } from "@/components/shell/states";
import { api, idempotencyKey, unwrap } from "@/lib/api/client";
import { errorMessage } from "@/lib/api/errors";
import { useAssessment } from "@/lib/api/queries";
import type { AnswerIn, AttemptResult, Question } from "@/lib/api/types";
import { normaliseBand, plural } from "@/lib/format";
import { mutations } from "@/lib/mutations";

const LETTERS = "ABCDE";
const buzz = () => {
  try {
    navigator.vibrate?.(10);
  } catch {}
};

function answered(q: Question, a?: AnswerIn): boolean {
  if (!a) return false;
  if (q.type === "mcq") return !!a.option_id;
  if (q.type === "true_false") return a.value != null;
  return !!a.text?.trim();
}

export default function QuizPage() {
  const { assessmentId } = useParams<{ assessmentId: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const assessment = useAssessment(assessmentId);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [startError, setStartError] = useState<unknown>(null);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, AnswerIn>>({});
  const [result, setResult] = useState<AttemptResult | null>(null);
  const startedAt = useRef(new Date());
  const started = useRef(false);
  const submitKey = useRef(idempotencyKey());

  const start = () => {
    setStartError(null);
    unwrap(api.POST("/api/v1/assessments/{assessment_id}/attempts", { params: { path: { assessment_id: assessmentId } } }))
      .then((a) => setAttemptId(a.attempt_id))
      .catch(setStartError);
  };
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST("/api/v1/assessments/{assessment_id}/submit", {
          params: { path: { assessment_id: assessmentId }, header: { "Idempotency-Key": submitKey.current } },
          body: {
            attempt_id: attemptId,
            responses: (assessment.data?.questions ?? []).map((q) => ({ question_id: q.id, answer: answers[q.id] ?? {} })),
          },
        }),
      ),
    onMutate: buzz,
    onSuccess: (r) => {
      setResult(r);
      mutations
        .recordSession({ activity_type: "quiz", topic_id: assessment.data?.topic_id, started_at: startedAt.current.toISOString(), ended_at: new Date().toISOString() })
        .catch(() => {});
      qc.invalidateQueries({ queryKey: ["analytics"] });
      qc.invalidateQueries({ queryKey: ["roadmap"] });
      qc.invalidateQueries({ queryKey: ["recommendations"] });
      qc.invalidateQueries({ queryKey: ["assessments"] });
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });

  const close = () => router.back();

  if (result) return <Results result={result} questions={assessment.data?.questions ?? []} topicId={assessment.data?.topic_id ?? null} onClose={close} />;

  const questions = assessment.data?.questions ?? [];
  const q = questions[index];
  const a = q ? answers[q.id] : undefined;
  const last = index === questions.length - 1;
  const setAnswer = (v: AnswerIn) => q && setAnswers((s) => ({ ...s, [q.id]: v }));

  return (
    <Frame>
      <TopBar
        title="Quiz"
        onBack={close}
        backLabel="Back, leave quiz"
        actions={questions.length ? <span className="metric app-muted">{index + 1} / {questions.length}</span> : null}
      />
      {questions.length ? (
        <div style={{ padding: "0 16px" }}>
          <StepProgress steps={questions.length} current={index + 1} label={`Question ${index + 1} of ${questions.length}`} />
        </div>
      ) : null}
      <main className="app-main app-main--tight" style={{ paddingTop: 16 }} lang={assessment.data?.language}>
        {assessment.isPending ? (
          <ScreenSkeleton hero={false} rows={4} />
        ) : assessment.error ? (
          <ErrorNotice error={assessment.error} title="This quiz isn't available" onRetry={() => assessment.refetch()} />
        ) : startError ? (
          <ErrorNotice error={startError} title="Couldn't start the quiz" onRetry={start} />
        ) : !q ? (
          <EmptyState kind="quizzes" />
        ) : (
          <div key={q.id} className="app-stack sp-enter">
            <p className="app-caption app-muted app-p">{assessment.data?.title}</p>
            <h2 className="title" style={{ fontSize: 22, lineHeight: "30px", margin: "0 0 8px" }}><MathText text={q.prompt} /></h2>
            {q.type === "mcq" ? (
              <div className="app-stack" role="group" aria-label="Answers">
                {q.options.map((o, i) => (
                  <OptionCard
                    key={o.id}
                    letter={LETTERS[i] ?? String(i + 1)}
                    state={a?.option_id === o.id ? "selected" : "idle"}
                    onClick={() => setAnswer({ option_id: o.id })}
                  >
                    <MathText text={o.text} />
                  </OptionCard>
                ))}
              </div>
            ) : q.type === "true_false" ? (
              <div className="app-stack" role="group" aria-label="True or false">
                {[true, false].map((v, i) => (
                  <OptionCard key={String(v)} letter={LETTERS[i]} state={a?.value === v ? "selected" : "idle"} onClick={() => setAnswer({ value: v })}>
                    {v ? "True" : "False"}
                  </OptionCard>
                ))}
              </div>
            ) : (
              <Input label="Your answer" multiline rows={3} maxLength={2000} value={a?.text ?? ""} onChange={(e) => setAnswer({ text: e.target.value })} placeholder="Write a short answer" />
            )}
          </div>
        )}
      </main>
      {q ? (
        <div className="app-thumb" style={{ display: "flex" }}>
          {index > 0 ? (
            <Button variant="secondary" size="lg" icon="chevron-left" onClick={() => setIndex(index - 1)}>
              Back
            </Button>
          ) : null}
          {last ? (
            <Button size="lg" fullWidth icon="check" disabled={!attemptId || !answered(q, a)} loading={submit.isPending} onClick={() => submit.mutate()}>
              {submit.isPending ? "Checking…" : "Submit answers"}
            </Button>
          ) : (
            <Button size="lg" fullWidth iconEnd="chevron-right" disabled={!answered(q, a)} onClick={() => setIndex(index + 1)}>
              Next question
            </Button>
          )}
        </div>
      ) : null}
    </Frame>
  );
}

function Results({ result, questions, topicId, onClose }: { result: AttemptResult; questions: Question[]; topicId: string | null; onClose: () => void }) {
  const router = useRouter();
  const band = normaliseBand(result.mastery?.band);
  const mastered = band === "mastered";
  const [review, setReview] = useState<number | null>(null);
  const score = Math.round(result.score);
  const next = result.next_step;
  // CelebrationScreen: a short haptic when a topic reaches Mastered, where supported.
  useEffect(() => {
    if (mastered) navigator.vibrate?.([10, 40, 10]);
  }, [mastered]);
  const nextHref =
    next?.action === "review_flashcards" ? "/review" : next?.topic_id ? `/learn/${next.topic_id}` : "/roadmap";

  return (
    <Frame>
      <TopBar title="Results" onBack={onClose} />
      <main className="app-main">
        <section className="sp-enter relative grid justify-items-center gap-2 overflow-hidden rounded-2xl bg-panel-sage px-5 py-7 text-center">
          {mastered ? <Confetti /> : null}
          <Illustration name={mastered ? "trophy" : score >= 70 ? "target" : "bulb"} size={mastered ? 130 : 100} animated={mastered} float={mastered} />
          <h1 className="sp-display app-h1">{mastered ? "Topic mastered" : score >= 70 ? "Nearly there" : "Keep going"}</h1>
          <p className="app-p">
            {result.correct_count} out of {result.question_count} correct.{" "}
            {mastered ? "You're ready for the next topic." : "Review the explanations below, then try again."}
          </p>
        </section>

        <Card surface="outlined">
          <div className="app-row" style={{ gap: 16 }}>
            <ProgressRing value={score} size={88} tone="auto" label="Quiz score" />
            <div className="app-stack app-stack--sm">
              {result.mastery ? <MasteryBadge score={Math.round(result.mastery.mastery_score)} band={band} /> : null}
              {result.mastery?.previous_score != null ? (
                <span className="app-muted">
                  Mastery was {Math.round(result.mastery.previous_score)}%, now <strong style={{ color: "var(--ink)" }}><CountUp value={Math.round(result.mastery.mastery_score)} suffix="%" /></strong>
                </span>
              ) : (
                <span className="app-muted">Mastery is an estimate from your quiz answers, not a qualification.</span>
              )}
            </div>
          </div>
        </Card>

        {result.weak_concepts.length ? (
          <Callout tone="mistake" title="Concepts to review">
            <ul className="app-list">
              {result.weak_concepts.map((w) => (
                <li key={w.concept}>
                  {w.concept}: missed {w.missed} of {plural(w.total, "question")}
                </li>
              ))}
            </ul>
          </Callout>
        ) : null}
        {result.review_cards_added ? (
          <NoticeBanner tone="info" title={`${plural(result.review_cards_added, "question")} added to Review`}>
            {result.review_cards_added === 1 ? "It comes back as a review card" : "They come back as review cards"}, spaced out so you remember{" "}
            {result.review_cards_added === 1 ? "it" : "them"}.{" "}
            <Link href="/review">Review now</Link>
          </NoticeBanner>
        ) : null}
        {next ? <NoticeBanner tone="info" title="Suggested next step">{next.reason}</NoticeBanner> : null}

        <section className="app-stack">
          <h2 className="sp-display app-h2">Your answers</h2>
          {result.results.map((r, i) => (
            <Card key={r.question_id} surface="outlined" padding="sm">
              <button type="button" className="app-row app-link-button" style={{ width: "100%", textAlign: "left", color: "var(--ink)", fontWeight: 400 }} onClick={() => setReview(i)}>
                <Icon name={r.is_correct ? "circle-check" : "circle-alert"} size={20} label={r.is_correct ? "Correct" : "Incorrect"} className={r.is_correct ? "app-ok" : "app-bad"} />
                <span style={{ flex: 1 }}><MathText text={r.prompt} /></span>
                <Icon name="chevron-right" size={16} />
              </button>
            </Card>
          ))}
        </section>
      </main>
      <div className="app-thumb">
        <Button size="lg" fullWidth iconEnd="chevron-right" onClick={() => router.replace(nextHref)}>
          {next?.action === "review_flashcards" ? "Review cards" : next?.topic_id && next.topic_id !== topicId ? "Next topic" : mastered ? "Back to roadmap" : "Review the lesson"}
        </Button>
        {topicId ? (
          <Button variant="secondary" fullWidth icon="rotate-ccw" onClick={() => router.replace(`/learn/${topicId}?quiz=1`)}>
            Practise again
          </Button>
        ) : null}
      </div>
      {review != null ? <ReviewSheet result={result} questions={questions} index={review} onIndex={setReview} onClose={() => setReview(null)} /> : null}
    </Frame>
  );
}

function ReviewSheet({ result, questions, index, onIndex, onClose }: { result: AttemptResult; questions: Question[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const r = result.results[index];
  const correct = r.correct_answer as { option_id?: string; value?: boolean; accepted_answers?: string[] };
  const mine = (r.your_answer ?? {}) as AnswerIn;
  const options =
    r.type === "true_false"
      ? [{ id: "true", text: "True" }, { id: "false", text: "False" }]
      : questions.find((q) => q.id === r.question_id)?.options ?? [];
  const last = index === result.results.length - 1;
  return (
    <Sheet
      open
      className="app-sheet"
      title={r.is_correct ? "Correct" : "Not quite"}
      onClose={onClose}
      footer={[
        <span key="n" className="metric app-muted">{index + 1} / {result.results.length}</span>,
        last ? (
          <Button key="d" onClick={onClose}>Done</Button>
        ) : (
          <Button key="x" iconEnd="chevron-right" onClick={() => onIndex(index + 1)}>Next question</Button>
        ),
      ]}
    >
      <p className="app-p" style={{ fontWeight: 600 }}><MathText text={r.prompt} /></p>
      {r.type === "short_answer" ? (
        <div className="app-stack app-stack--sm">
          <p className="app-p"><span className="app-muted">Your answer: </span>{mine.text || "No answer"}</p>
          {correct.accepted_answers?.length ? <p className="app-p"><span className="app-muted">Accepted: </span><MathText text={correct.accepted_answers.join(" · ")} /></p> : null}
          {r.feedback ? <p className="app-p"><MathText text={r.feedback} /></p> : null}
        </div>
      ) : (
        <ReviewOptions r={r} options={options} correct={correct} mine={mine} />
      )}
      <Callout tone="tip" title="Why"><p className="app-p"><MathText text={r.explanation} /></p></Callout>
    </Sheet>
  );
}

function ReviewOptions({ r, options, correct, mine }: {
  r: AttemptResult["results"][number];
  options: { id: string; text: string }[];
  correct: { option_id?: string; value?: boolean };
  mine: AnswerIn;
}) {
  const tf = r.type === "true_false";
  return (
    <div className="app-stack app-stack--sm">
      {options.map((o, i) => {
        const isCorrect = tf ? correct.value === (o.id === "true") : correct.option_id === o.id;
        const isMine = tf ? mine.value === (o.id === "true") : mine.option_id === o.id;
        return (
          <OptionCard key={o.id} letter={LETTERS[i] ?? String(i + 1)} state={isCorrect ? "correct" : isMine ? "incorrect" : "dimmed"} disabled>
            <MathText text={o.text} />
            {isMine ? <span className="app-sr"> (your answer)</span> : null}
          </OptionCard>
        );
      })}
    </div>
  );
}
