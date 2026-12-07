"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, EmptyState, IconButton, Input, TopBar, TopicRow } from "@/components/ds";
import { useToast } from "@/components/providers/toast";
import { Frame, Nav } from "@/components/shell/frame";
import { AppSheet } from "@/components/shell/sheet";
import { ErrorNotice, ScreenSkeleton } from "@/components/shell/states";
import { errorMessage } from "@/lib/api/errors";
import { qk, useCurrentRoadmap, useGoals, usePlaylists } from "@/lib/api/queries";
import { minutesLabel, plural } from "@/lib/format";
import { mutations } from "@/lib/mutations";
import { playlistMeta } from "@/features/study/format";

export default function PlaylistsPage() {
  const router = useRouter();
  const lists = usePlaylists();
  const [newOpen, setNewOpen] = useState(false);

  return (
    <Frame>
      <TopBar
        title="Playlists"
        onBack={() => router.push("/vault")}
        backLabel="Back to Vault"
        actions={<IconButton icon="plus" label="New playlist" variant="secondary" onClick={() => setNewOpen(true)} />}
      />
      <main className="app-main">
        <p className="app-p app-muted">Line up lectures, reading, practice and revision in the order you want to study them.</p>
        {lists.isPending ? (
          <ScreenSkeleton hero={false} />
        ) : lists.error ? (
          <ErrorNotice error={lists.error} title="Couldn't load your playlists" onRetry={() => lists.refetch()} />
        ) : lists.data.length === 0 ? (
          <EmptyState
            illustration="book"
            title="No playlists yet"
            description="Make one like “DSA Week 1”, or build one from a roadmap module in a tap."
            actionLabel="New playlist"
            onAction={() => setNewOpen(true)}
          />
        ) : (
          <div className="app-stack app-stack--sm">
            {lists.data.map((p, i) => (
              <div key={p.id} className="sp-enter" style={{ ["--i" as string]: Math.min(i, 6) }}>
                <TopicRow
                  title={p.title}
                  meta={playlistMeta(p)}
                  icon={p.item_count && p.done_count === p.item_count ? "circle-check" : "list-video"}
                  tone={p.item_count && p.done_count === p.item_count ? "sage" : "lilac"}
                  action={<IconButton icon="chevron-right" label={`Open ${p.title}`} onClick={() => router.push(`/playlists/${p.id}`)} />}
                />
              </div>
            ))}
          </div>
        )}
      </main>
      <Nav />
      <NewPlaylistSheet open={newOpen} onClose={() => setNewOpen(false)} />
    </Frame>
  );
}

function NewPlaylistSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const goals = useGoals("active");
  const goal = goals.data?.find((g) => g.active_roadmap_id);
  const roadmap = useCurrentRoadmap(open ? goal?.id : undefined);
  const [title, setTitle] = useState("");

  const done = (id: string) => {
    qc.invalidateQueries({ queryKey: qk.playlists });
    onClose();
    router.push(`/playlists/${id}`);
  };
  const create = useMutation({
    mutationFn: () => mutations.createPlaylist({ title: title.trim() }),
    onSuccess: (p) => done(p.id),
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const fromModule = useMutation({
    mutationFn: (moduleId: string) => mutations.playlistFromModule(moduleId),
    onSuccess: (p) => done(p.id),
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });

  return (
    <AppSheet open={open} title="New playlist" onClose={onClose}>
      <form
        className="app-stack app-stack--sm"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim()) create.mutate();
        }}
      >
        <Input label="Name" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. DSA Week 1" maxLength={120} />
        <Button type="submit" fullWidth disabled={!title.trim()} loading={create.isPending}>Create playlist</Button>
      </form>
      {roadmap.data?.modules.length ? (
        <section className="app-stack app-stack--sm">
          <h3 className="app-p" style={{ fontWeight: 700 }}>Or start from a module of “{goal?.title}”</h3>
          <p className="app-caption app-muted app-p">Each topic&apos;s lesson, the videos and reading you saved for it, and a topic check, then a revision step.</p>
          {roadmap.data.modules.map((m) => (
            <TopicRow
              key={m.id}
              title={m.title}
              meta={`${plural(m.topics.length, "topic")} · ${minutesLabel(m.topics.reduce((s, t) => s + t.estimated_minutes, 0))}`}
              icon="map"
              tone="primary"
              action={<Button size="sm" variant="secondary" loading={fromModule.isPending && fromModule.variables === m.id} onClick={() => fromModule.mutate(m.id)}>Use</Button>}
            />
          ))}
        </section>
      ) : null}
    </AppSheet>
  );
}
