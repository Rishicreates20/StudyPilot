"use client";

import { Suspense, useState } from "react";
import { useParams } from "next/navigation";
import {
  Badge, Button, Callout, Card, CodeBlock, IconButton, Illustration, Panel, SegmentedControl, Skeleton, TopBar, FocusPill,
} from "@/components/ds";
import { MathText } from "@/components/math-text";
import { Frame } from "@/components/shell/frame";
import { useDesktopShell } from "@/components/shell/desktop";
import { ErrorNotice } from "@/components/shell/states";
import { AskSheet } from "@/features/ask-sheet";
import { DesktopLessonReader } from "@/features/lesson/desktop-reader";
import { MODES, useLessonController, type LessonController } from "@/features/lesson/controller";
import { TopicSources } from "@/features/lesson/topic-sources";
import { VideosSheet } from "@/features/lesson/videos-sheet";
import { Tour } from "@/features/tour/tour";
import type { Language, LessonMode } from "@/lib/api/types";
import { clock, minutesLabel } from "@/lib/format";

function LessonScreen() {
  const { topicId } = useParams<{ topicId: string }>();
  const c = useLessonController(topicId);
  const desktop = useDesktopShell();
  return (
    <>
      {desktop ? <DesktopLessonReader c={c} /> : <PhoneLesson c={c} />}
      <Tour name="lesson" ready={!!c.content && !c.loading && !c.finishAndQuiz.isPending} />
    </>
  );
}

/** The phone reader (below 1024px): TopBar with the timer, depth switch, the lesson, a sticky finish / quiz button. */
function PhoneLesson({ c }: { c: LessonController }) {
  const { topicId, topic, mode, setMode, lesson, content, loading, lessonError, timer, generate, finish, finished, quiz, finishAndQuiz, cards, leave } = c;
  // "Practise again" on the results screen comes back here and starts writing on its own.
  const writingQuiz = quiz.isPending || finishAndQuiz.isPending;
  const [askOpen, setAskOpen] = useState(false);
  const [videosOpen, setVideosOpen] = useState(false);

  return (
    <Frame>
      <TopBar
        onBack={leave}
        backLabel="Back to roadmap"
        title={topic.data?.title ?? "Lesson"}
        actions={<FocusPill time={clock(timer.seconds)} paused={timer.paused} />}
      />
      <main className="app-main" lang={lesson.data?.language}>
        <div className="app-row app-row--between">
          <SegmentedControl label="Lesson depth" value={mode} onChange={(v) => setMode(v as LessonMode)} options={MODES} />
          <IconButton icon={timer.paused ? "play" : "pause"} label={timer.paused ? "Resume timer" : "Pause timer"} variant="secondary" onClick={() => timer.setPaused(!timer.paused)} />
        </div>

        {topic.error ? <ErrorNotice error={topic.error} title="Couldn't open this topic" onRetry={() => topic.refetch()} /> : null}

        {loading ? (
          <div className="app-stack" aria-busy="true">
            <Card surface="outlined" padding="sm">
              <div className="app-row" style={{ gap: 14 }}>
                <Illustration name="book" size={48} animated />
                <p className="app-p">{generate.isPending ? "Writing your lesson…" : "Opening your lesson…"}</p>
              </div>
            </Card>
            <Skeleton height={24} width="70%" />
            <Skeleton height={96} />
            <Skeleton height={96} />
          </div>
        ) : lessonError ? (
          <ErrorNotice error={lessonError} title="Couldn't load this lesson" onRetry={c.retry} />
        ) : content ? (
          <article className="app-stack sp-enter">
            <div className="app-row" style={{ gap: 8, flexWrap: "wrap" }}>
              {topic.data ? <Badge tone="neutral" icon="clock">{minutesLabel(topic.data.estimated_minutes)}</Badge> : null}
              {lesson.data?.ai_generated !== false ? <Badge tone="neutral" icon="sparkles">AI-generated</Badge> : null}
              {lesson.data?.source_document_ids.length ? <Badge tone="primary" icon="file-text">From your notes</Badge> : null}
            </div>
            <h1 className="sp-display app-h1" style={{ fontSize: 32, lineHeight: "36px" }}><MathText text={content.title} /></h1>
            <Callout tone="objective" title="By the end you can">
              <ul className="app-list">{content.objectives.map((o) => <li key={o}><MathText text={o} /></li>)}</ul>
            </Callout>
            <div className="app-reading">
              {content.sections.map((s) => (
                <section key={s.heading}>
                  <h2 className="title" style={{ margin: "8px 0" }}><MathText text={s.heading} /></h2>
                  <p><MathText text={s.body} /></p>
                </section>
              ))}
            </div>
            {content.key_terms?.length ? (
              <Card surface="outlined">
                <h2 className="title" style={{ margin: "0 0 8px" }}>Key terms</h2>
                <dl className="app-stack app-stack--sm" style={{ margin: 0 }}>
                  {content.key_terms.map((k) => (
                    <div key={k.term}>
                      <dt style={{ fontWeight: 600 }}><MathText text={k.term} /></dt>
                      <dd className="app-muted" style={{ margin: 0 }}><MathText text={k.definition} /></dd>
                    </div>
                  ))}
                </dl>
              </Card>
            ) : null}
            {content.examples?.map((ex) => (
              <Card key={ex.title} surface="outlined">
                <div className="app-stack app-stack--sm">
                  <h2 className="title" style={{ margin: 0 }}><MathText text={ex.title} /></h2>
                  <p className="app-p" style={{ whiteSpace: "pre-line" }}><MathText text={ex.body} /></p>
                  {ex.code ? <CodeBlock code={ex.code} language={ex.code_language ?? undefined} /> : null}
                </div>
              </Card>
            ))}
            {content.common_mistakes?.length ? (
              <Callout tone="mistake" title="Common mistakes">
                <ul className="app-list">{content.common_mistakes.map((m) => <li key={m}><MathText text={m} /></li>)}</ul>
              </Callout>
            ) : null}
            {content.quick_check?.length ? <QuickCheck items={content.quick_check} /> : null}
            <Callout tone="tip" title="In short"><p className="app-p"><MathText text={content.summary} /></p></Callout>
            <div className="app-row" style={{ gap: 8, flexWrap: "wrap" }} data-tour="lesson-tools">
              <Button size="sm" variant="secondary" icon="sparkles" onClick={() => setAskOpen(true)}>Ask your notes</Button>
              <Button size="sm" variant="secondary" icon="layers" loading={cards.isPending} onClick={() => cards.mutate()}>Make flashcards</Button>
              <Button size="sm" variant="secondary" icon="play" onClick={() => setVideosOpen(true)}>Videos</Button>
              <Button size="sm" variant="ghost" icon="refresh-cw" loading={generate.isPending} onClick={() => generate.mutate(true)}>Rewrite</Button>
            </div>
          </article>
        ) : null}

        {topic.data ? <TopicSources topicId={topicId} /> : null}

        {finished ? (
          <Panel tone="lilac" title="Lesson done" eyebrow={topic.data?.title}>
            <p className="app-p">Three to five quick questions show how well it stuck. They also update your mastery.</p>
          </Panel>
        ) : null}
      </main>
      {content ? (
        <div className="app-thumb" data-tour="lesson-finish">
          {finished || writingQuiz || topic.data?.status === "completed" ? (
            <Button size="lg" fullWidth iconEnd="chevron-right" loading={writingQuiz} onClick={() => quiz.mutate()}>
              {writingQuiz ? "Writing your quiz…" : "Take the quiz"}
            </Button>
          ) : (
            <Button size="lg" fullWidth icon="check" loading={finish.isPending} onClick={() => finish.mutate()}>
              Finish lesson
            </Button>
          )}
        </div>
      ) : null}
      <AskSheet open={askOpen} onClose={() => setAskOpen(false)} topicId={topicId} title="Ask about this topic" />
      <VideosSheet open={videosOpen} onClose={() => setVideosOpen(false)} topicId={topicId} language={(lesson.data?.language as Language) ?? "en"} />
    </Frame>
  );
}

function QuickCheck({ items }: { items: { question: string; answer: string }[] }) {
  const [shown, setShown] = useState<Set<number>>(new Set());
  return (
    <Card surface="outlined">
      <h2 className="title" style={{ margin: "0 0 8px" }}>Quick check</h2>
      <div className="app-stack">
        {items.map((q, i) => (
          <div key={i} className="app-stack app-stack--sm">
            <p className="app-p" style={{ fontWeight: 600 }}><MathText text={q.question} /></p>
            {shown.has(i) ? (
              <p className="app-p app-muted"><MathText text={q.answer} /></p>
            ) : (
              <div>
                <Button size="sm" variant="ghost" icon="eye" onClick={() => setShown(new Set(shown).add(i))}>Show answer</Button>
              </div>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}

export default function LessonPage() {
  return (
    <Suspense>
      <LessonScreen />
    </Suspense>
  );
}
