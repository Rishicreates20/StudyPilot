"use client";

import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Chip, IconButton, NoticeBanner, Sheet, Skeleton } from "@/components/ds";
import { MathText, selectedText } from "@/components/math-text";
import { useDesktopShell } from "@/components/shell/desktop";
import { WebSources } from "@/features/answer-card";
import { quoteFromSelection } from "@/features/lesson/reader-storage";
import { api, unwrap } from "@/lib/api/client";
import { errorMessage, isDailyLimit } from "@/lib/api/errors";
import { qk, useAskOptions } from "@/lib/api/queries";
import type { Citation, LessonMode, TutorDone } from "@/lib/api/types";
import { isDemo } from "@/lib/env";
import { deviceTimeZone } from "@/lib/format";
import { Composer } from "./composer";
import { ReplyText } from "./reply-text";
import { askTutor } from "./stream";

/** What the learner is looking at. Each topic and each document has its own chat; the Vault has one for everything. */
export type TutorPlace = { topicId: string; mode: LessonMode } | { documentId: string; sectionId?: string | null } | "vault";

export interface TutorHandle {
  open: () => void;
  ask: (question: string) => void;
}

interface Turn {
  id: string;
  question: string;
  quote: string | null;
  answer: string;
  citations: Citation[];
  web_status?: TutorDone["web_status"];
  web_sources?: TutorDone["web_sources"];
  /** Looking on the web before it starts to write. */
  searching?: boolean;
  state: "writing" | "done" | "stopped" | "failed";
  error?: unknown;
  /** The reply finished but wasn't kept, so the tutor won't remember it. */
  unsaved?: boolean;
}

const placeQuery = (place: TutorPlace) =>
  place === "vault" ? {} : "topicId" in place ? { topic_id: place.topicId } : { document_id: place.documentId };
const placeId = (place: TutorPlace) => (place === "vault" ? "vault" : "topicId" in place ? place.topicId : place.documentId);

/**
 * The live tutor: a message box that stays on screen beside whatever is being read, and the chat it opens. On a laptop
 * the chat sits next to the text; on a phone it's a sheet. Selecting text marked `data-tutor-text` asks about it.
 */
export function Tutor(props: {
  place: TutorPlace;
  /** What this chat is about, shown under its title. */
  about?: string;
  suggestions: string[];
  placeholder?: string;
  /** false shows the chat alone, already open; closing it calls `onClose`. */
  dock?: boolean;
  onClose?: () => void;
  /** Another chat is open on top: this one keeps its draft and reply, but can't be reached until that one closes. */
  covered?: boolean;
  ref?: Ref<TutorHandle>;
}) {
  return <TutorChat key={placeId(props.place)} {...props} />;
}

function TutorChat({ place, about, suggestions, placeholder = "Ask your tutor anything", dock = true, onClose, covered = false, ref }: Parameters<typeof Tutor>[0]) {
  const qc = useQueryClient();
  const desktop = useDesktopShell();
  const [open, setOpen] = useState(!dock);
  const [text, setText] = useState("");
  const [quote, setQuote] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const running = useRef<AbortController | null>(null);
  const dockInput = useRef<HTMLTextAreaElement>(null);
  const chatInput = useRef<HTMLTextAreaElement>(null);
  const canSearchWeb = useAskOptions(open).data?.web_search === true;
  const [webOn, setWebOn] = useState(false);
  const web = canSearchWeb && webOn;
  const busy = turns.at(-1)?.state === "writing";

  // Read once per visit: this screen adds its own turns, so fetching again would only repeat them.
  const past = useQuery({
    queryKey: qk.tutor(placeId(place)),
    enabled: open && !isDemo,
    staleTime: Infinity,
    gcTime: 0,
    queryFn: () => unwrap(api.GET("/api/v1/ai/tutor/messages", { params: { query: placeQuery(place) } })),
  });
  const earlier: Turn[] = (past.data?.turns ?? [])
    .filter((t) => !turns.some((x) => x.id === t.id))
    .map((t) => ({ ...t, quote: t.quote ?? null, state: "done" }));

  useEffect(() => () => running.current?.abort(), []);

  const send = useCallback(
    async (question: string, about: string | null) => {
      const q = question.trim();
      if (!q || running.current) return;
      const abort = new AbortController();
      running.current = abort;
      const id = `new-${Date.now()}`;
      const patch = (change: (t: Turn) => Partial<Turn>) => setTurns((list) => list.map((t) => (t.id === id ? { ...t, ...change(t) } : t)));
      setOpen(true);
      // A failed try at the same question is replaced, not repeated.
      setTurns((list) => [...list.filter((t) => t.state !== "failed" || t.question !== q), { id, question: q, quote: about, answer: "", citations: [], state: "writing" }]);
      try {
        const where = place === "vault" ? {} : "topicId" in place
          ? { topic_id: place.topicId, lesson_mode: place.mode }
          : { document_id: place.documentId, section_id: place.sectionId };
        const done = await askTutor({ lesson_mode: "standard", ...where, message: q, quote: about, web, timezone: deviceTimeZone() },
          (piece) => patch((t) => ({ answer: t.answer + piece })), abort.signal, () => patch(() => ({ searching: true })));
        patch(() => ({ ...done, id: done.history_id ?? id, state: "done" }));
        qc.invalidateQueries({ queryKey: qk.questions });
      } catch (error) {
        patch(() => (abort.signal.aborted ? { state: "stopped" } : { state: "failed", error }));
      } finally {
        running.current = null;
        qc.invalidateQueries({ queryKey: qk.usage });
      }
    },
    [place, qc, web],
  );

  useImperativeHandle(ref, () => ({
    open: () => setOpen(true),
    ask: (q) => {
      if (!running.current) return void send(q, null);
      // Still replying to something else: keep the question in the box, after anything already typed there.
      setOpen(true);
      setText((t) => (!t.trim() ? q : t.includes(q) ? t : `${t}\n${q}`));
    },
  }), [send]);

  // Text selected in the lesson or notes becomes what the next message is about.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const onSelect = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const sel = window.getSelection();
        const node = sel?.anchorNode;
        const el = node instanceof Element ? node : node?.parentElement;
        if (!sel || sel.isCollapsed || !el?.closest("[data-tutor-text]")) return;
        const q = quoteFromSelection(selectedText(sel), 600);
        if (q) setQuote(q);
      }, 250);
    };
    document.addEventListener("selectionchange", onSelect);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", onSelect);
    };
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    onClose?.();
    // Back to where they were typing. On a phone that would bring the keyboard up over the lesson.
    if (desktop) requestAnimationFrame(() => dockInput.current?.focus());
  }, [desktop, onClose]);

  useEffect(() => {
    if (open && desktop) chatInput.current?.focus();
  }, [open, desktop]);

  const composer = (docked: boolean) => (
    <Composer
      inputRef={docked ? dockInput : chatInput}
      value={text}
      onChange={setText}
      onSend={() => {
        void send(text, quote);
        setText("");
        setQuote(null);
      }}
      onStop={() => running.current?.abort()}
      busy={busy}
      placeholder={docked || !(earlier.length || turns.length) ? placeholder : "Ask a follow-up"}
      quote={quote}
      onClearQuote={() => setQuote(null)}
      // In the closed box, only while it's on, so nobody searches the web without seeing it.
      web={canSearchWeb && (webOn || !docked) ? { on: webOn, onChange: setWebOn } : undefined}
      onOpen={docked ? () => setOpen(true) : undefined}
    />
  );

  return (
    <>
      {dock && !(open && desktop) ? <div className="tutor-dock" data-tour="tutor" inert={open || covered}>{composer(true)}</div> : null}
      {open ? (
        <ChatFrame desktop={desktop} covered={covered} about={about} onClose={close} footer={composer(false)}>
          <Messages
            turns={[...earlier, ...turns]}
            loading={past.isLoading}
            failedToLoad={!!past.error}
            history={past.data?.enabled}
            busy={busy}
            suggestions={suggestions}
            onAsk={(q) => void send(q, null)}
            onRetry={(t) => void send(t.question, t.quote)}
          />
        </ChatFrame>
      ) : null}
    </>
  );
}

function ChatFrame({ desktop, covered, about, onClose, footer, children }: { desktop: boolean; covered: boolean; about?: string; onClose: () => void; footer: ReactNode; children: ReactNode }) {
  if (!desktop) {
    // On the page itself: inside the dock's layer, the bottom navigation would cover the message box.
    return createPortal(
      <Sheet open title="Your tutor" onClose={onClose} className="app-sheet tutor-sheet" footer={footer}>
        {about ? <p className="app-caption app-muted app-p"><MathText text={about} /></p> : null}
        {children}
      </Sheet>,
      document.body,
    );
  }
  return (
    <aside className="tutor-panel" aria-label="Your tutor" inert={covered} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), onClose())}>
      <header className="tutor-panel__head">
        <div>
          <h2 className="tutor-panel__title">Your tutor</h2>
          {about ? <p className="app-caption app-muted app-p"><MathText text={about} /></p> : null}
        </div>
        <IconButton icon="x" label="Close the chat" onClick={onClose} />
      </header>
      <div className="tutor-panel__body" tabIndex={0}>{children}</div>
      <footer className="tutor-panel__foot">{footer}</footer>
    </aside>
  );
}

function Messages(props: {
  turns: Turn[]; loading: boolean; failedToLoad: boolean; history?: boolean; busy: boolean; suggestions: string[];
  onAsk: (q: string) => void; onRetry: (t: Turn) => void;
}) {
  const { turns } = props;
  const list = useRef<HTMLDivElement>(null);
  const last = turns.at(-1);
  // Follow the reply as it's written, unless the learner has scrolled up to read something else.
  const follow = useRef(true);
  useEffect(() => {
    const box = list.current?.closest<HTMLElement>(".sp-sheet__body, .tutor-panel__body");
    if (!box) return;
    const onScroll = () => {
      follow.current = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    };
    box.addEventListener("scroll", onScroll, { passive: true });
    return () => box.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    follow.current = true;
  }, [turns.length]);
  useEffect(() => {
    const box = list.current?.closest<HTMLElement>(".sp-sheet__body, .tutor-panel__body");
    if (box && follow.current) box.scrollTop = box.scrollHeight;
  }, [turns.length, last?.answer, last?.state]);

  if (props.loading && !turns.length) {
    return <div ref={list} className="tutor-list" aria-busy="true"><Skeleton height={40} width="60%" /><Skeleton height={96} /></div>;
  }
  return (
    <div ref={list} className="tutor-list">
      {props.failedToLoad ? <NoticeBanner tone="info">Your earlier messages didn&apos;t load. You can still ask.</NoticeBanner> : null}
      {turns.length ? null : (
        <div className="app-stack">
          <p className="app-p">Stuck on something? Ask in your own words, as many times as you need. Your tutor can see what you&apos;re reading{props.history === false ? "." : " and remembers what you've asked before."}</p>
          <div className="study-chips">
            {props.suggestions.map((s) => <Chip key={s} onClick={() => props.onAsk(s)}>{s}</Chip>)}
          </div>
        </div>
      )}
      {turns.map((t) => <TurnView key={t.id} turn={t} busy={props.busy} onRetry={() => props.onRetry(t)} />)}
      {/* Only finished replies are read out; announcing every word as it arrives would talk over itself. */}
      <p className="app-sr" role="status">{last?.state === "writing" ? (last.searching && !last.answer ? "Your tutor is searching the web" : "Your tutor is replying") : last?.id && last.state === "done" ? last.answer : ""}</p>
      {turns.length ? <p className="app-caption app-muted app-p">AI-generated. Check important facts against your notes.</p> : null}
    </div>
  );
}

function TurnView({ turn: t, busy, onRetry }: { turn: Turn; busy: boolean; onRetry: () => void }) {
  return (
    <div className="tutor-turn">
      <div className="tutor-ask">
        {t.quote ? <p className="tutor-ask__quote">“<MathText text={t.quote} />”</p> : null}
        <p><MathText text={t.question} /></p>
      </div>
      {t.answer ? <ReplyText text={t.answer} /> : null}
      {t.state === "writing" && !t.answer && t.searching ? <p className="app-caption app-muted app-p">Searching the web…</p> : null}
      {t.state === "writing" && !t.answer ? <p className="tutor-thinking" aria-hidden><span /><span /><span /></p> : null}
      {t.state === "stopped" ? <p className="app-caption app-muted app-p">You stopped this reply.</p> : null}
      {t.unsaved ? <p className="app-caption app-muted app-p">This reply couldn&apos;t be saved, so your tutor won&apos;t remember it.</p> : null}
      {t.state === "failed" ? (
        <NoticeBanner tone="error">
          <div className="app-stack app-stack--sm">
            <span>{errorMessage(t.error)}</span>
            {isDailyLimit(t.error) ? null : <div><Button size="sm" variant="secondary" icon="refresh-cw" disabled={busy} onClick={onRetry}>Try again</Button></div>}
          </div>
        </NoticeBanner>
      ) : null}
      {t.citations.length ? (
        <p className="app-caption app-muted app-p">From your notes: {sources(t.citations)}</p>
      ) : null}
      <WebSources status={t.web_status} sources={t.web_sources} />
    </div>
  );
}

/** "Biology notes, p. 3, p. 5; Lecture 2, 4:10" */
export function sources(citations: Citation[]): string {
  const by = new Map<string, string[]>();
  for (const c of citations) {
    const at = c.page_number == null ? null
      : c.page_unit === "seconds" ? `${Math.floor(c.page_number / 60)}:${String(c.page_number % 60).padStart(2, "0")}`
      : c.page_unit === "page" ? `p. ${c.page_number}` : null;
    const places = by.get(c.document_title) ?? [];
    if (at && !places.includes(at)) places.push(at);
    by.set(c.document_title, places);
  }
  return [...by].map(([title, places]) => [title, ...places].join(", ")).join("; ");
}
