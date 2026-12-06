"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, EmptyState, Input, TopicRow } from "@/components/ds";
import { useToast } from "@/components/providers/toast";
import { AppSheet } from "@/components/shell/sheet";
import { ErrorNotice } from "@/components/shell/states";
import { errorMessage } from "@/lib/api/errors";
import { qk, usePlaylists } from "@/lib/api/queries";
import type { PlaylistItemCreate } from "@/lib/api/types";
import { minutesLabel, plural } from "@/lib/format";
import { mutations } from "@/lib/mutations";

/** Add one item (a video, a reading, a topic step, a task) to one of the learner's playlists, or to a new one. */
export function AddToPlaylistSheet({ open, onClose, item, label }: { open: boolean; onClose: () => void; item: PlaylistItemCreate; label: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const lists = usePlaylists();
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");

  const add = useMutation({
    mutationFn: async (target: { id?: string; title?: string }) => {
      const id = target.id ?? (await mutations.createPlaylist({ title: target.title! })).id;
      await mutations.addPlaylistItem(id, item);
      return { id, title: target.title ?? lists.data?.find((p) => p.id === id)?.title ?? "playlist" };
    },
    onSuccess: ({ id, title: t }) => {
      qc.invalidateQueries({ queryKey: qk.playlists });
      toast({ message: `Added to “${t}”`, actionLabel: "Open", onAction: () => router.push(`/playlists/${id}`) });
      setCreating(false);
      setTitle("");
      onClose();
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });

  return (
    <AppSheet open={open} title="Add to a playlist" onClose={onClose}>
      <p className="app-p app-muted">{label}</p>
      {lists.error ? <ErrorNotice error={lists.error} onRetry={() => lists.refetch()} /> : null}
      {lists.data?.length ? (
        <div className="app-stack app-stack--sm">
          {lists.data.map((p) => (
            <TopicRow
              key={p.id}
              title={p.title}
              meta={`${plural(p.item_count, "item")}${p.total_minutes ? ` · ${minutesLabel(p.total_minutes)}` : ""}`}
              icon="list-video"
              tone="lilac"
              action={<Button size="sm" variant="secondary" loading={add.isPending && add.variables?.id === p.id} onClick={() => add.mutate({ id: p.id })}>Add</Button>}
            />
          ))}
        </div>
      ) : lists.isPending ? null : !creating ? (
        <EmptyState icon="list-video" title="No playlists yet" description="Make one, like “DSA Week 1”, and add this to it." animated={false} />
      ) : null}
      {creating ? (
        <form
          className="app-stack app-stack--sm"
          onSubmit={(e) => {
            e.preventDefault();
            if (title.trim()) add.mutate({ title: title.trim() });
          }}
        >
          <Input label="Playlist name" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Class 12 Physics · Optics" maxLength={120} autoFocus />
          <Button type="submit" fullWidth disabled={!title.trim()} loading={add.isPending && !add.variables?.id}>Create and add</Button>
        </form>
      ) : (
        <Button variant="ghost" fullWidth icon="plus" onClick={() => setCreating(true)}>New playlist</Button>
      )}
    </AppSheet>
  );
}
