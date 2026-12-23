"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, FlashcardDeck, IconButton, Input, Skeleton, TopBar, type DeckCard } from "@/components/ds";
import { MathText } from "@/components/math-text";
import { useToast } from "@/components/providers/toast";
import { Frame, Nav } from "@/components/shell/frame";
import { AppSheet } from "@/components/shell/sheet";
import { ErrorNotice } from "@/components/shell/states";
import { api, unwrap } from "@/lib/api/client";
import { errorMessage } from "@/lib/api/errors";
import { qk, useDueCards } from "@/lib/api/queries";
import type { Flashcard as Card_, Rating } from "@/lib/api/types";
import { speakMath } from "@/lib/math";
import { mutations } from "@/lib/mutations";

const deckOf = (c: Card_) => (c.deck && c.deck !== "default" ? c.deck : undefined);

const toDeckCard = (c: Card_, label?: string): DeckCard => ({
  id: c.id, front: c.front, back: c.back, interval: c.interval_days, intervals: c.next_intervals, label, lang: c.language,
});

export default function ReviewPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const due = useDueCards();
  const [queue, setQueue] = useState<Card_[] | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const startedAt = useRef<Date | null>(null);

  // The queue is built once, from a fresh answer rather than a cached one, and never changes with a rating.
  useEffect(() => {
    if (due.data && !due.isFetching && queue === null) setQueue(due.data.items);
  }, [due.data, due.isFetching, queue]);

  const { cards, deckName } = useMemo(() => {
    const list = queue ?? [];
    // One deck is named above the card; a mix is named on each card.
    const mixed = new Set(list.map(deckOf)).size > 1;
    return { cards: list.map((c) => toDeckCard(c, mixed ? deckOf(c) : undefined)), deckName: mixed || !list[0] ? undefined : deckOf(list[0]) };
  }, [queue]);

  // Saved in the background: the deck has already moved on, so a slow or failed save never holds the learner up.
  const rate = useMutation({
    mutationFn: ({ id, rating }: { id: string; rating: Rating }) =>
      unwrap(api.POST("/api/v1/flashcards/{card_id}/review", { params: { path: { card_id: id } }, body: { rating } })),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.due }),
    onError: (e, v) =>
      toast({ tone: "error", message: `That rating wasn't saved. ${errorMessage(e)}`, actionLabel: "Try again", onAction: () => rate.mutate(v) }),
  });

  /** Session finished: save the study time once per run through the deck. */
  function finish() {
    if (!startedAt.current) return;
    mutations
      .recordSession({ activity_type: "flashcards", started_at: startedAt.current.toISOString(), ended_at: new Date().toISOString() })
      .catch(() => {})
      .finally(() => qc.invalidateQueries({ queryKey: ["analytics"] }));
    startedAt.current = null;
  }

  return (
    <Frame>
      <TopBar
        title="Review"
        onBack={() => router.push("/today")}
        backLabel="Back to Today"
        actions={<IconButton icon="plus" label="Add a card" variant="secondary" onClick={() => setAddOpen(true)} />}
      />
      <main className="app-main">
        {queue === null ? (
          due.error && !due.isFetching ? (
            <ErrorNotice error={due.error} title="Couldn't load your cards" onRetry={() => due.refetch()} />
          ) : (
            <>
              <Skeleton height={8} />
              <Skeleton height={320} radius="var(--radius-xl)" />
            </>
          )
        ) : (
          <FlashcardDeck
            cards={cards}
            deck={deckName}
            keyboard={!addOpen}
            renderText={(text) => <MathText text={text} />}
            speakText={speakMath}
            onRate={(card, rating) => {
              startedAt.current ??= new Date();
              rate.mutate({ id: card.id, rating });
            }}
            onFlip={() => {
              startedAt.current ??= new Date();
              try {
                navigator.vibrate?.(10);
              } catch {}
            }}
            onFinish={finish}
            onExit={() => router.push("/today")}
            emptyText="Finish a lesson and choose “Make flashcards”, or add your own card. Due cards show up here."
            emptyAction={<Button onClick={() => router.push("/today")}>Back to Today</Button>}
          />
        )}
      </main>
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
