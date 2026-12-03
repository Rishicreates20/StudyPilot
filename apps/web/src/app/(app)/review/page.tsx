"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Card, CountUp, EmptyState, Flashcard, IconButton, Illustration, Input, ProgressBar, Skeleton, TopBar } from "@/components/ds";
import { useToast } from "@/components/providers/toast";
import { Frame, Nav } from "@/components/shell/frame";
import { AppSheet } from "@/components/shell/sheet";
import { ErrorNotice } from "@/components/shell/states";
import { api, unwrap } from "@/lib/api/client";
import { errorMessage } from "@/lib/api/errors";
import { qk, useDueCards } from "@/lib/api/queries";
import type { Flashcard as Card_, Rating } from "@/lib/api/types";
import { plural } from "@/lib/format";
import { mutations } from "@/lib/mutations";

const RATINGS: [Rating, string][] = [
  ["again", "Again"],
  ["hard", "Hard"],
  ["good", "Good"],
  ["easy", "Easy"],
];

/** The design-system rating dock, labelled with the scheduler's own next intervals for this card. */
function Dock({ card, onRate, disabled }: { card: Card_; onRate: (r: Rating) => void; disabled: boolean }) {
  const iv = card.next_intervals ?? {};
  return (
    <div className="sp-dock" role="group" aria-label="Rate your recall">
      {RATINGS.map(([r, label]) => (
        <button key={r} type="button" className={`sp-rate sp-rate--${r}`} disabled={disabled} onClick={() => onRate(r)}>
          {label}
          {iv[r] ? <small>{iv[r]}</small> : null}
        </button>
      ))}
    </div>
  );
}

/** Cards with several lines (missed quiz questions list their options) keep their line breaks, in sentence case. */
function multiline(text: string, front: boolean) {
  if (!text.includes("\n")) return text;
  return (
    <span style={{ display: "block", whiteSpace: "pre-line", textAlign: "left", textTransform: "none", font: front ? "var(--text-title)" : undefined }}>
      {text}
    </span>
  );
}

export default function ReviewPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const due = useDueCards();
  const [queue, setQueue] = useState<Card_[] | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [reviewed, setReviewed] = useState(0);
  const [addOpen, setAddOpen] = useState(false);
  const startedAt = useRef<Date | null>(null);

  // Take a snapshot of the due queue so the order doesn't shift mid-session.
  useEffect(() => {
    if (due.data && queue === null) setQueue(due.data.items);
  }, [due.data, queue]);

  const card = queue?.[0];
  const total = useMemo(() => (queue ? queue.length + reviewed : 0), [queue, reviewed]);

  const rate = useMutation({
    mutationFn: ({ id, rating }: { id: string; rating: Rating }) =>
      unwrap(api.POST("/api/v1/flashcards/{card_id}/review", { params: { path: { card_id: id } }, body: { rating } })),
    onMutate: () => {
      startedAt.current ??= new Date();
    },
    onSuccess: (_r, { rating }) => {
      setQueue((q) => {
        if (!q) return q;
        const [head, ...rest] = q;
        // "Again" comes back at the end of this session.
        return rating === "again" ? [...rest, head] : rest;
      });
      setReviewed((n) => n + 1);
      setFlipped(false);
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });

  // Session finished: save study time and refresh counts.
  const saved = useRef(false);
  useEffect(() => {
    if (queue && queue.length === 0 && reviewed > 0 && !saved.current) {
      saved.current = true;
      if (startedAt.current) {
        mutations.recordSession({ activity_type: "flashcards", started_at: startedAt.current.toISOString(), ended_at: new Date().toISOString() }).catch(() => {});
      }
      qc.invalidateQueries({ queryKey: ["analytics"] });
      qc.invalidateQueries({ queryKey: qk.due });
    }
  }, [queue, reviewed, qc]);

  return (
    <Frame>
      <TopBar
        title="Review"
        actions={<IconButton icon="plus" label="Add a card" variant="secondary" onClick={() => setAddOpen(true)} />}
      />
      <main className="app-main">
        {due.isPending || queue === null ? (
          due.error ? (
            <ErrorNotice error={due.error} title="Couldn't load your cards" onRetry={() => due.refetch()} />
          ) : (
            <>
              <Skeleton height={8} />
              <Skeleton height={320} radius="var(--radius-xl)" />
            </>
          )
        ) : card ? (
          <>
            <ProgressBar value={total ? (reviewed / total) * 100 : 0} label={`${reviewed} of ${plural(total, "card")}`} showValue={false} />
            <div key={card.id + reviewed} className="sp-enter" lang={card.language}>
              <Flashcard
                front={multiline(card.front, true)}
                back={multiline(card.back, false)}
                deck={card.deck !== "default" ? card.deck : undefined}
                flipped={flipped}
                onFlip={(f) => {
                  setFlipped(f);
                  try {
                    navigator.vibrate?.(10);
                  } catch {}
                }}
              />
            </div>
            <p className="app-caption app-muted app-p" style={{ textAlign: "center" }}>
              {flipped ? "How well did you remember it?" : "Recall the answer, then tap the card to check."}
            </p>
          </>
        ) : reviewed > 0 ? (
          <div className="app-center sp-enter">
            <Illustration name="trophy" size={120} animated float />
            <h1 className="sp-display app-h1">
              <CountUp value={reviewed} /> {reviewed === 1 ? "card" : "cards"} reviewed
            </h1>
            <p className="app-p app-muted">That&apos;s today&apos;s recall done. We&apos;ll bring each card back just before you&apos;d forget it.</p>
          </div>
        ) : (
          <EmptyState
            illustration="cards"
            title="No cards due"
            description="Finish a lesson and choose “Make flashcards”, or add your own card. Due cards show up here."
            actionLabel="Continue lesson"
            onAction={() => router.push("/today")}
          />
        )}
        {due.data && queue?.length === 0 && due.data.new_count + due.data.due_count > 0 && reviewed === 0 ? (
          <Card surface="outlined" padding="sm">
            <p className="app-p">More cards are waiting.</p>
            <Button size="sm" variant="secondary" onClick={() => { setQueue(null); due.refetch(); }}>Load more</Button>
          </Card>
        ) : null}
      </main>
      {card && flipped ? (
        <div className="app-thumb">
          <Dock card={card} disabled={rate.isPending} onRate={(rating) => rate.mutate({ id: card.id, rating })} />
        </div>
      ) : card ? (
        <div className="app-thumb">
          <Button size="lg" fullWidth icon="rotate-ccw" onClick={() => setFlipped(true)}>Show answer</Button>
        </div>
      ) : null}
      <Nav />
      <AddCardSheet open={addOpen} onClose={() => setAddOpen(false)} onAdded={(c) => setQueue((q) => (q ? [...q, c] : [c]))} />
    </Frame>
  );
}

function AddCardSheet({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (c: Card_) => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const add = useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/flashcards", { body: { front: front.trim(), back: back.trim() } })),
    onSuccess: (c) => {
      onAdded(c);
      qc.invalidateQueries({ queryKey: ["flashcards"] });
      toast("Card added");
      setFront("");
      setBack("");
      onClose();
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  return (
    <AppSheet
      open={open}
      title="Add a card"
      onClose={onClose}
      footer={[
        <Button key="c" variant="secondary" onClick={onClose}>Cancel</Button>,
        <Button key="a" icon="plus" loading={add.isPending} disabled={!front.trim() || !back.trim()} onClick={() => add.mutate()}>Add card</Button>,
      ]}
    >
      <Input label="Prompt" value={front} onChange={(e) => setFront(e.target.value)} placeholder="e.g. What is aᵐ × aⁿ?" maxLength={1000} />
      <Input label="Answer" multiline rows={3} value={back} onChange={(e) => setBack(e.target.value)} placeholder="e.g. aᵐ⁺ⁿ: add the powers when the bases match" maxLength={2000} />
    </AppSheet>
  );
}
