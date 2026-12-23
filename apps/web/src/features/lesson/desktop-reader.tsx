"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useQueries } from "@tanstack/react-query";
import {
  Badge, Button, Callout, CodeBlock, CommentThread, DesktopShell, Illustration, KeyTerms, LessonOutline, ProgressBar,
  ReaderToolbar, SegmentedControl, Skeleton, SuggestionList, type CommentItem, type IllustrationName,
} from "@/components/ds";
import { MathText, selectedText } from "@/components/math-text";
import { useAuth } from "@/components/providers/auth";
import { AppSideNav } from "@/components/shell/desktop";
import { ErrorNotice } from "@/components/shell/states";
import { AskSheet } from "@/features/ask-sheet";
import { qk, fetchCurrentRoadmap, useAssessments, useDocuments, useDueCards, useGoals, useMe, useSavedResources } from "@/lib/api/queries";
import type { Language, LessonContent, LessonMode, Roadmap } from "@/lib/api/types";
import { clock, minutesLabel, relativeTime } from "@/lib/format";
import { MODES, type LessonController } from "./controller";
import { quoteFromSelection, useBookmark, useLessonNotes, useReaderSize } from "./reader-storage";
import { buildSuggestions, type Suggestion } from "./suggestions";
import { TopicSources } from "./topic-sources";
import { VideosSheet } from "./videos-sheet";

/** Main column width from which the depth switch fits in the toolbar without wrapping. */
const WIDE_TOOLBAR = 900;
const AVATARS: IllustrationName[] = ["student", "mentor"];

interface OutlineEntry {
  id: string;
  label: string;
}

/** The lesson's h2s in reading order: its own section headings, then the worked examples, quick check and summary. */
function outlineOf(content: LessonContent): OutlineEntry[] {
  const out = content.sections.map((s, i) => ({ id: `section-${i + 1}`, label: s.heading }));
  if (content.examples?.length) out.push({ id: "worked-example", label: content.examples.length > 1 ? "Worked examples" : "Worked example" });
  if (content.quick_check?.length) out.push({ id: "quick-check", label: "Quick check" });
  out.push({ id: "summary", label: "In short" });
  return out;
}

/** Finds the roadmap (and module) a topic belongs to among the learner's goals, for the breadcrumb and weak spots. */
function useTopicPlace(topicId: string) {
  const goals = useGoals();
  const live = (goals.data ?? []).filter((g) => g.status !== "archived");
  const roadmaps = useQueries({
    queries: live.map((g) => ({ queryKey: qk.roadmap(g.id), queryFn: () => fetchCurrentRoadmap(g.id) })),
  });
  // A handful of goals at most, so a plain scan each render is cheap.
  for (const r of roadmaps) {
    const rm = r.data as Roadmap | null | undefined;
    const mod = rm?.modules.find((m) => m.topics.some((t) => t.id === topicId));
    if (rm && mod) return { roadmap: rm, module: mod, topics: rm.modules.flatMap((m) => m.topics) };
  }
  return null;
}

/**
 * The desktop lesson reader (signed in, ≥1024px), after DesktopLessonReader in the design system: SideNav with the
 * lesson outline and progress, a sticky ReaderToolbar (breadcrumb, timer, text size, bookmark, Focus mode), the
 * article in a reading column, and a rail with real suggestions and the learner's private notes.
 */
export function DesktopLessonReader({ c }: { c: LessonController }) {
  const router = useRouter();
  const { session } = useAuth();
  const userId = session?.user?.id ?? null;
  const me = useMe();
  const { topicId, topic, mode, setMode, lesson, content, loading, lessonError, timer, generate, cards, finishAndQuiz, quiz } = c;

  const [focus, setFocus] = useState(false);
  const [size, setSize] = useReaderSize();
  const { bookmark, toggle: toggleBookmark } = useBookmark(userId, topicId);
  const { notes, add: addNote, remove: removeNote } = useLessonNotes(userId, topicId);
  const [pendingQuote, setPendingQuote] = useState<string | null>(null);
  const [askOpen, setAskOpen] = useState(false);
  const [videosOpen, setVideosOpen] = useState(false);

  const place = useTopicPlace(topicId);
  const outline = useMemo(() => (content ? outlineOf(content) : []), [content]);
  const [active, setActive] = useState<string | null>(null);
  const [reachedEnd, setReachedEnd] = useState(false);
  const articleRef = useRef<HTMLElement>(null);
  const columnRef = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  const [railShown, setRailShown] = useState(true);

  // Esc leaves Focus mode.
  useEffect(() => {
    if (!focus) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFocus(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [focus]);

  // The depth switch sits in the toolbar only when the main column is wide enough; the rail exists from 1280px.
  useEffect(() => {
    const el = columnRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWide(entry.contentRect.width >= WIDE_TOOLBAR));
    ro.observe(el);
    const mq = window.matchMedia("(min-width: 1280px)");
    const onMq = () => setRailShown(mq.matches);
    onMq();
    mq.addEventListener("change", onMq);
    return () => {
      ro.disconnect();
      mq.removeEventListener("change", onMq);
    };
  }, []);

  // Active section: the last heading that has scrolled past the top of the reading area. IntersectionObserver fires as
  // headings cross the band under the toolbar; the end-of-lesson box marks the last section once it's in view.
  useEffect(() => {
    const article = articleRef.current;
    const root = article?.closest<HTMLElement>(".sp-desk__main") ?? null;
    if (!article || !root || !outline.length) return;
    const heads = outline.map((o) => document.getElementById(o.id)).filter((h): h is HTMLElement => !!h);
    const end = article.querySelector<HTMLElement>("[data-reader-end]");
    const pick = () => {
      const top = root.getBoundingClientRect().top + 120;
      let current = heads[0]?.id ?? null;
      for (const h of heads) if (h.getBoundingClientRect().top <= top) current = h.id;
      const ended = !!end && end.getBoundingClientRect().top < root.getBoundingClientRect().bottom - 40;
      if (ended) current = heads[heads.length - 1]?.id ?? current;
      setActive(current);
      setReachedEnd(ended);
    };
    const io = new IntersectionObserver(pick, { root, rootMargin: "0px 0px -60% 0px", threshold: [0, 1] });
    heads.forEach((h) => io.observe(h));
    const endIo = new IntersectionObserver(pick, { root, threshold: [0, 1] });
    if (end) endIo.observe(end);
    pick();
    return () => {
      io.disconnect();
      endIo.disconnect();
    };
  }, [outline]);

  // Selecting lesson text prefills the quote on the next note.
  useEffect(() => {
    const article = articleRef.current;
    if (!article) return;
    const onUp = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.anchorNode || !article.contains(sel.anchorNode)) return;
      const q = quoteFromSelection(selectedText(sel));
      if (q) setPendingQuote(q);
    };
    article.addEventListener("mouseup", onUp);
    article.addEventListener("keyup", onUp);
    return () => {
      article.removeEventListener("mouseup", onUp);
      article.removeEventListener("keyup", onUp);
    };
  }, [content]);

  const activeIndex = Math.max(0, outline.findIndex((o) => o.id === active));
  // Sections above the one being read count as read; reaching the end of the lesson marks them all.
  const outlineItems = outline.map((o, i) => ({
    id: o.id,
    label: <MathText text={o.label} />,
    status: (i < activeIndex || reachedEnd ? "done" : i === activeIndex ? "active" : "upcoming") as "done" | "active" | "upcoming",
  }));
  const read = outlineItems.filter((o) => o.status === "done").length;

  function scrollTo(id: string) {
    const el = document.getElementById(id);
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    setActive(id);
    el.focus({ preventScroll: true });
  }

  // "Suggested for you": only the learner's real data for this topic.
  const assessments = useAssessments();
  const due = useDueCards();
  const library = useSavedResources();
  const docs = useDocuments();
  const suggestions = useMemo(
    () =>
      buildSuggestions({
        topicId,
        hasLesson: !!content,
        assessments: assessments.data ?? [],
        dueCards: due.data?.items ?? [],
        library: library.data?.items ?? [],
        sourceDocuments: (docs.data ?? []).filter((d) => lesson.data?.source_document_ids.includes(d.id)),
        roadmapTopics: place?.topics ?? [],
      }),
    [topicId, content, assessments.data, due.data, library.data, docs.data, lesson.data?.source_document_ids, place],
  );
  const suggestionItems = suggestions.map((s) => ({
    illustration: s.illustration,
    kind: s.kind,
    title: s.title,
    reason: s.reason,
    href: "href" in s.target ? s.target.href : "url" in s.target ? s.target.url : "#",
    onClick: (e: React.MouseEvent) => openSuggestion(s, e),
  }));
  function openSuggestion(s: Suggestion, e: React.MouseEvent) {
    if ("action" in s.target) {
      e.preventDefault();
      if (!finishAndQuiz.isPending) finishAndQuiz.mutate();
    } else if ("url" in s.target) {
      e.preventDefault();
      window.open(s.target.url, "_blank", "noopener,noreferrer");
    } else if (!(e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      router.push(s.target.href);
    }
  }

  // Private notes, shown with the learner's own name and avatar.
  const profile = me.data;
  const myName = profile?.display_name || profile?.email?.split("@")[0] || "You";
  const myAvatar = AVATARS.find((a) => a === profile?.avatar);
  const noteItems: CommentItem[] = notes.map((n) => ({
    id: n.id,
    name: myName,
    avatar: myAvatar,
    time: [relativeTime(n.createdAt), n.sectionLabel].filter(Boolean).join(" · "),
    quote: n.quote ? <MathText text={n.quote} /> : undefined,
    text: n.text,
  }));
  const activeLabel = outline[activeIndex]?.label ?? null;

  const rail = (
    <>
      {suggestionItems.length ? <SuggestionList items={suggestionItems} /> : null}
      <CommentThread
        title="My notes"
        comments={noteItems}
        placeholder="Write a note to yourself about this lesson…"
        hint="Only you see these, on this device. Select lesson text to quote it."
        pendingQuote={pendingQuote}
        onClearQuote={() => setPendingQuote(null)}
        onSubmit={(text) => {
          addNote(text, pendingQuote, activeLabel);
          setPendingQuote(null);
        }}
        onDelete={(item) => item.id && removeNote(item.id)}
      />
    </>
  );

  const roadmapHref = place ? `/roadmap?goal=${place.roadmap.goal_id}` : "/roadmap";
  const crumbs = [
    { label: "Roadmap", href: roadmapHref, onClick: (e: React.MouseEvent) => { e.preventDefault(); router.push(roadmapHref); } },
    // The topic is named once, as the article's h1, so the trail stops at its module.
    ...(place ? [{ label: place.module.title }] : []),
  ];
  const depthSwitch = (
    <SegmentedControl label="Lesson depth" value={mode} onChange={(v) => setMode(v as LessonMode)} options={MODES} />
  );
  const done = c.finished || topic.data?.status === "completed";

  return (
    <DesktopShell
      focus={focus}
      onFocusChange={setFocus}
      sidebar={
        <AppSideNav
          outlineTitle={outline.length ? "This lesson" : undefined}
          outline={outline.length ? <LessonOutline items={outlineItems} onSelect={scrollTo} /> : undefined}
          footer={outline.length ? <ProgressBar label={`${read} of ${outline.length} sections`} value={Math.round((read / outline.length) * 100)} /> : undefined}
        />
      }
      rail={railShown ? rail : undefined}
    >
      <div ref={columnRef} className="app-reader-column">
        <ReaderToolbar
          onBack={c.leave}
          backLabel="Back to roadmap"
          crumbs={crumbs}
          depth={wide ? MODES.find((m) => m.value === mode)?.value : undefined}
          depthOptions={MODES}
          onDepthChange={(v) => setMode(v as LessonMode)}
          time={clock(timer.seconds)}
          paused={timer.paused}
          onTogglePause={() => timer.setPaused(!timer.paused)}
          fontSize={size}
          onFontSize={setSize}
          bookmarked={!!bookmark}
          onBookmark={() => toggleBookmark({ title: topic.data?.title ?? content?.title ?? "Lesson", sectionId: active, sectionLabel: activeLabel })}
          focus={focus}
          onFocus={() => setFocus(!focus)}
        />
        <article ref={articleRef} className="sp-reader" data-size={size} lang={lesson.data?.language}>
          {topic.error ? <ErrorNotice error={topic.error} title="Couldn't open this topic" onRetry={() => topic.refetch()} /> : null}
          {loading ? (
            <div className="app-stack" aria-busy="true">
              <div className="app-row" style={{ gap: 14 }}>
                <Illustration name="book" size={56} animated />
                <p className="app-p">{generate.isPending ? "Writing your lesson…" : "Opening your lesson…"}</p>
              </div>
              <Skeleton height={56} width="80%" />
              <Skeleton height={120} />
              <Skeleton height={24} width="60%" />
              <Skeleton height={160} />
            </div>
          ) : lessonError ? (
            <ErrorNotice error={lessonError} title="Couldn't load this lesson" onRetry={c.retry} />
          ) : content ? (
            <div className="sp-enter">
              <div className="sp-reader__meta">
                {topic.data ? <Badge tone="neutral" icon="clock">{minutesLabel(topic.data.estimated_minutes)}</Badge> : null}
                {lesson.data?.ai_generated !== false ? <Badge tone="primary" icon="sparkles">AI-generated</Badge> : null}
                {lesson.data?.source_document_ids.length ? <Badge tone="primary" icon="file-text">From your notes</Badge> : null}
                {place ? <Badge tone="neutral">{`Module ${place.roadmap.modules.indexOf(place.module) + 1}`}</Badge> : null}
              </div>
              <h1 className="sp-reader__title"><MathText text={content.title} /></h1>
              {!wide ? <div className="sp-reader__depth">{depthSwitch}</div> : null}
              {bookmark?.sectionId && bookmark.sectionId !== active && outline.some((o) => o.id === bookmark.sectionId) ? (
                <p className="app-reader-resume">
                  <Button size="sm" variant="secondary" icon="bookmark" onClick={() => scrollTo(bookmark.sectionId!)}>
                    {`Back to your bookmark: ${bookmark.sectionLabel ?? "section"}`}
                  </Button>
                </p>
              ) : null}
              <Callout tone="objective" title="By the end you can">
                <ul>{content.objectives.map((o) => <li key={o}><MathText text={o} /></li>)}</ul>
              </Callout>

              {content.sections.map((s, i) => (
                <section key={`${i}-${s.heading}`} aria-labelledby={`section-${i + 1}`}>
                  <h2 id={`section-${i + 1}`} tabIndex={-1}><MathText text={s.heading} /></h2>
                  <Paragraphs text={s.body} />
                  {/* Key terms break up the text after the first section, as in the design. */}
                  {i === 0 && content.sections.length > 1 && content.key_terms?.length ? <Terms content={content} /> : null}
                </section>
              ))}
              {content.sections.length <= 1 && content.key_terms?.length ? <Terms content={content} /> : null}

              {content.examples?.length ? (
                <section aria-labelledby="worked-example">
                  <h2 id="worked-example" tabIndex={-1}>{content.examples.length > 1 ? "Worked examples" : "Worked example"}</h2>
                  {content.examples.map((ex) => (
                    <Callout key={ex.title} tone="tip" title={<span><MathText text={ex.title} /></span>}>
                      <Paragraphs text={ex.body} />
                      {ex.code ? <CodeBlock code={ex.code} language={ex.code_language ?? undefined} /> : null}
                    </Callout>
                  ))}
                </section>
              ) : null}
              {content.common_mistakes?.length ? (
                <Callout tone="mistake" title="Common mistakes">
                  <ul>{content.common_mistakes.map((m) => <li key={m}><MathText text={m} /></li>)}</ul>
                </Callout>
              ) : null}

              {content.quick_check?.length ? (
                <section aria-labelledby="quick-check">
                  <h2 id="quick-check" tabIndex={-1}>Quick check</h2>
                  <QuickCheckBoxes items={content.quick_check} />
                </section>
              ) : null}

              <section aria-labelledby="summary">
                <h2 id="summary" tabIndex={-1}>In short</h2>
                <Paragraphs text={content.summary} />
              </section>

              <div className="app-reader-tools" data-tour="lesson-tools" role="group" aria-label="More with this lesson">
                <Button size="sm" variant="secondary" icon="sparkles" onClick={() => setAskOpen(true)}>Ask your notes</Button>
                <Button size="sm" variant="secondary" icon="layers" loading={cards.isPending} onClick={() => cards.mutate()}>Make flashcards</Button>
                <Button size="sm" variant="secondary" icon="play" onClick={() => setVideosOpen(true)}>Videos</Button>
                <Button size="sm" variant="ghost" icon="refresh-cw" loading={generate.isPending} onClick={() => generate.mutate(true)}>Rewrite</Button>
              </div>

              <TopicSources topicId={topicId} goalId={place?.roadmap.goal_id} />

              <section className="sp-reader__next" data-reader-end data-tour="lesson-finish">
                <Illustration name="quiz" size={72} animated />
                <div>
                  <h2>{done ? "Lesson done. Check yourself?" : "Ready to check yourself?"}</h2>
                  <p>Five quick questions. Your score updates your mastery for this topic.</p>
                </div>
                <Button size="lg" iconEnd="chevron-right" loading={finishAndQuiz.isPending || quiz.isPending} onClick={() => finishAndQuiz.mutate()}>
                  {finishAndQuiz.isPending || quiz.isPending ? "Writing your quiz…" : done ? "Take the quiz" : "Finish and take the quiz"}
                </Button>
              </section>

              {/* Under 1280px there's no rail, so suggestions and notes follow the lesson. */}
              {!railShown && !focus ? <div className="app-reader-after">{rail}</div> : null}
            </div>
          ) : null}
        </article>
      </div>
      <AskSheet open={askOpen} onClose={() => setAskOpen(false)} topicId={topicId} title="Ask about this topic" />
      <VideosSheet open={videosOpen} onClose={() => setVideosOpen(false)} topicId={topicId} language={(lesson.data?.language as Language) ?? "en"} />
    </DesktopShell>
  );
}

function Terms({ content }: { content: LessonContent }) {
  return <KeyTerms terms={(content.key_terms ?? []).map((k) => [<MathText key="term" text={k.term} />, <MathText key="def" text={k.definition} />] as [ReactNode, ReactNode])} />;
}

/** Lesson text as paragraphs (blank lines split them; single line breaks are kept). */
function Paragraphs({ text }: { text: string }) {
  const parts = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return (
    <>
      {parts.map((p, i) => (
        <p key={i} style={{ whiteSpace: "pre-line" }}><MathText text={p} /></p>
      ))}
    </>
  );
}

/** The lesson's quick-check questions as two-up boxes; each answer stays hidden until asked for. */
function QuickCheckBoxes({ items }: { items: { question: string; answer: string }[] }) {
  const [shown, setShown] = useState<Set<number>>(new Set());
  return (
    <div className="sp-reader__grid">
      {items.map((q, i) => (
        <div key={i} className="sp-reader__box">
          <h3 style={{ marginTop: 0 }}><MathText text={q.question} /></h3>
          {shown.has(i) ? (
            <p><MathText text={q.answer} /></p>
          ) : (
            <Button size="sm" variant="ghost" icon="eye" onClick={() => setShown(new Set(shown).add(i))}>Show answer</Button>
          )}
        </div>
      ))}
    </div>
  );
}
