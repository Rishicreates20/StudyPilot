"use client";

import { useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Button, Chip, EmptyState, IconButton, Input, NoticeBanner, Panel, ProgressBar, SegmentedControl, TopBar, TopicRow,
} from "@/components/ds";
import { useToast } from "@/components/providers/toast";
import { Frame, Nav } from "@/components/shell/frame";
import { AppSheet } from "@/components/shell/sheet";
import { ErrorNotice, ScreenSkeleton } from "@/components/shell/states";
import { CATEGORY_ICON, CATEGORY_TONE, itemCategoryLabel, playlistMeta } from "@/features/study/format";
import { ShareToGroupSheet } from "@/features/study/share-to-group-sheet";
import { errorMessage } from "@/lib/api/errors";
import { qk, useCurrentRoadmap, useGoals, usePlaylist, useSavedResources } from "@/lib/api/queries";
import type { PlaylistDetail, PlaylistItem, PlaylistItemCreate } from "@/lib/api/types";
import { minutesLabel, plural } from "@/lib/format";
import { dataLabel, useLowData } from "@/lib/low-data";
import { mutations } from "@/lib/mutations";

export default function PlaylistPage() {
  const { playlistId } = useParams<{ playlistId: string }>();
  const router = useRouter();
  const pl = usePlaylist(playlistId);
  const [addOpen, setAddOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  return (
    <Frame>
      <TopBar
        title={pl.data?.title ?? "Playlist"}
        onBack={() => router.push("/playlists")}
        backLabel="Back to playlists"
        actions={
          pl.data ? (
            <div className="app-row" style={{ gap: 8 }}>
              <IconButton icon="users" label="Share with a study group" variant="secondary" onClick={() => setShareOpen(true)} />
              <IconButton icon="settings" label="Playlist settings" variant="secondary" onClick={() => setEditOpen(true)} />
            </div>
          ) : null
        }
      />
      <main className="app-main">
        {pl.isPending ? (
          <ScreenSkeleton />
        ) : pl.error ? (
          <ErrorNotice error={pl.error} title="Couldn't open this playlist" onRetry={() => pl.refetch()} />
        ) : (
          <PlaylistBody pl={pl.data} onAdd={() => setAddOpen(true)} />
        )}
      </main>
      {pl.data ? (
        <div className="app-thumb">
          <Button size="lg" fullWidth icon="plus" onClick={() => setAddOpen(true)}>Add to playlist</Button>
        </div>
      ) : null}
      <Nav />
      {pl.data ? (
        <>
          <AddItemSheet open={addOpen} onClose={() => setAddOpen(false)} pl={pl.data} />
          <ShareToGroupSheet open={shareOpen} onClose={() => setShareOpen(false)} target={{ kind: "playlist", playlistId: pl.data.id, title: pl.data.title }} />
          <EditSheet open={editOpen} onClose={() => setEditOpen(false)} pl={pl.data} />
        </>
      ) : null}
    </Frame>
  );
}

function PlaylistBody({ pl, onAdd }: { pl: PlaylistDetail; onAdd: () => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const { on: lowData } = useLowData();
  const [openItem, setOpenItem] = useState<PlaylistItem | null>(null);
  const key = qk.playlist(pl.id);

  const toggle = useMutation({
    mutationFn: (i: PlaylistItem) => mutations.updatePlaylistItem(i.id, { done: !i.done_at }),
    onMutate: (i) => {
      qc.setQueryData<PlaylistDetail>(key, (d) =>
        d && { ...d, items: d.items.map((x) => (x.id === i.id ? { ...x, done_at: i.done_at ? null : new Date().toISOString() } : x)), done_count: d.done_count + (i.done_at ? -1 : 1) },
      );
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: qk.playlists, exact: true });
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const quiz = useMutation({
    mutationFn: (topicId: string) => mutations.generateAssessment(topicId),
    onSuccess: (a) => router.push(`/quiz/${a.id}`),
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });

  function open(i: PlaylistItem) {
    if (!i.available) return setOpenItem(i);
    if (i.kind === "resource" && i.resource) window.open(i.resource.canonical_url, "_blank", "noopener");
    else if (i.kind === "lesson" && i.topic_id) router.push(`/learn/${i.topic_id}`);
    else if (i.kind === "quiz" && i.topic_id) quiz.mutate(i.topic_id);
    else if (i.kind === "revision") router.push("/review");
    else setOpenItem(i);
  }

  const pct = pl.item_count ? Math.round((100 * pl.done_count) / pl.item_count) : 0;
  return (
    <>
      <Panel eyebrow={playlistMeta(pl)} title={pl.title} description={pl.description ?? undefined} className="sp-enter">
        <ProgressBar value={pct} label={`${pl.done_count} of ${plural(pl.item_count, "item")} done`} showValue={false} tone="primary" />
      </Panel>
      {lowData && pl.items.some((i) => i.category === "lecture") ? (
        <NoticeBanner tone="info" icon="wifi-off" title="Low-data mode">
          Each lecture shows roughly how much data it uses. In the video player, pick 144p to use about a sixth of that.
        </NoticeBanner>
      ) : null}
      {pl.items.length === 0 ? (
        <EmptyState icon="list-video" title="Nothing here yet" description="Add saved videos and reading, steps from your roadmap, or your own tasks." actionLabel="Add something" onAction={onAdd} animated={false} />
      ) : (
        <ol className="app-stack app-stack--sm" style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {pl.items.map((i, n) => {
            const est = i.category === "lecture" ? dataLabel(i.resource?.duration_seconds) : undefined;
            const meta = [`${n + 1}. ${itemCategoryLabel(i)}`, i.minutes ? minutesLabel(i.minutes) : null, est, !i.available ? "No longer available" : null]
              .filter(Boolean)
              .join(" · ");
            return (
              <li key={i.id}>
                <TopicRow
                  title={<span style={i.done_at ? { textDecoration: "line-through", opacity: 0.7 } : undefined}>{i.title}</span>}
                  meta={meta}
                  icon={i.done_at ? "circle-check" : CATEGORY_ICON[i.category]}
                  tone={i.done_at ? "sage" : CATEGORY_TONE[i.category]}
                  action={
                    <div className="app-row" style={{ gap: 4 }}>
                      <IconButton icon={i.done_at ? "rotate-ccw" : "check"} label={i.done_at ? `Mark “${i.title}” not done` : `Mark “${i.title}” done`} onClick={() => toggle.mutate(i)} />
                      <IconButton icon="ellipsis" label={`More for “${i.title}”`} onClick={() => setOpenItem(i)} />
                    </div>
                  }
                />
              </li>
            );
          })}
        </ol>
      )}
      {openItem ? (
        <ItemSheet
          pl={pl}
          item={pl.items.find((x) => x.id === openItem.id) ?? openItem}
          onClose={() => setOpenItem(null)}
          onOpen={(i) => {
            setOpenItem(null);
            open(i);
          }}
          busy={quiz.isPending}
        />
      ) : null}
    </>
  );
}

function ItemSheet({ pl, item, onClose, onOpen, busy }: { pl: PlaylistDetail; item: PlaylistItem; onClose: () => void; onOpen: (i: PlaylistItem) => void; busy: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const key = qk.playlist(pl.id);
  const idx = pl.items.findIndex((x) => x.id === item.id);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: qk.playlists, exact: true });
  };

  const move = useMutation({
    mutationFn: (to: number) => {
      const ids = pl.items.map((x) => x.id);
      ids.splice(idx, 1);
      ids.splice(to, 0, item.id);
      return mutations.reorderPlaylist(pl.id, ids);
    },
    onSuccess: (d) => qc.setQueryData(key, d),
    onError: (e) => {
      refresh();
      toast({ tone: "error", message: errorMessage(e) });
    },
  });
  const remove = useMutation({
    mutationFn: () => mutations.deletePlaylistItem(item.id),
    onSuccess: () => {
      refresh();
      toast("Removed from the playlist");
      onClose();
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const openLabel = { resource: "Open", lesson: "Open lesson", quiz: "Take the topic check", revision: "Go to Review", task: "" }[item.kind];
  const est = item.category === "lecture" ? dataLabel(item.resource?.duration_seconds) : undefined;

  return (
    <AppSheet open title={item.title} onClose={onClose}>
      <p className="app-p app-muted">
        {[itemCategoryLabel(item), item.minutes ? minutesLabel(item.minutes) : null, item.resource?.source.name, est].filter(Boolean).join(" · ")}
      </p>
      {item.note ? <p className="app-p">{item.note}</p> : null}
      {!item.available ? (
        <NoticeBanner tone="info">{item.kind === "resource" ? "This resource was removed or hidden after reports." : "This topic isn't on your roadmap any more."} You can keep it as a reminder or remove it.</NoticeBanner>
      ) : null}
      <div className="app-stack app-stack--sm">
        {item.available && openLabel ? (
          <Button fullWidth icon={item.kind === "resource" ? "arrow-up-right" : "chevron-right"} loading={busy} onClick={() => onOpen(item)}>{openLabel}</Button>
        ) : null}
        <div className="app-row" style={{ gap: 8 }}>
          <Button variant="secondary" icon="arrow-up" disabled={idx <= 0} loading={move.isPending && move.variables === idx - 1} onClick={() => move.mutate(idx - 1)} style={{ flex: 1 }}>Move up</Button>
          <Button variant="secondary" icon="arrow-down" disabled={idx >= pl.items.length - 1} loading={move.isPending && move.variables === idx + 1} onClick={() => move.mutate(idx + 1)} style={{ flex: 1 }}>Move down</Button>
        </div>
        <Button variant="ghost" fullWidth icon="trash-2" loading={remove.isPending} onClick={() => remove.mutate()}>Remove from playlist</Button>
      </div>
    </AppSheet>
  );
}

type AddTab = "saved" | "topic" | "task";

function AddItemSheet({ open, onClose, pl }: { open: boolean; onClose: () => void; pl: PlaylistDetail }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState<AddTab>("saved");
  const [step, setStep] = useState<"lesson" | "quiz" | "revision">("lesson");
  const [task, setTask] = useState({ title: "", minutes: "", note: "" });
  const saved = useSavedResources(open && tab === "saved");
  const goals = useGoals("active");
  const goalId = pl.goal_id ?? goals.data?.find((g) => g.active_roadmap_id)?.id;
  const roadmap = useCurrentRoadmap(open && tab === "topic" ? goalId : undefined);
  const inList = useMemo(() => new Set(pl.items.map((i) => i.resource_id).filter(Boolean)), [pl.items]);
  const savedItems = useMemo(() => {
    const seen = new Set<string>();
    return (saved.data?.items ?? []).filter((x) => !seen.has(x.resource.resource_id) && seen.add(x.resource.resource_id));
  }, [saved.data]);

  const add = useMutation({
    mutationFn: (body: PlaylistItemCreate) => mutations.addPlaylistItem(pl.id, body),
    onSuccess: (i) => {
      qc.invalidateQueries({ queryKey: qk.playlist(pl.id) });
      qc.invalidateQueries({ queryKey: qk.playlists, exact: true });
      toast(`Added “${i.title}”`);
      if (i.kind === "task") setTask({ title: "", minutes: "", note: "" });
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const busy = (k: string) => add.isPending && JSON.stringify(add.variables).includes(k);

  return (
    <AppSheet open={open} title="Add to playlist" onClose={onClose}>
      <SegmentedControl
        label="What to add"
        fullWidth
        value={tab}
        onChange={(v) => setTab(v as AddTab)}
        options={[
          { value: "saved", label: "Saved" },
          { value: "topic", label: "Roadmap" },
          { value: "task", label: "Task" },
        ]}
      />
      {tab === "saved" ? (
        saved.error ? (
          <ErrorNotice error={saved.error} onRetry={() => saved.refetch()} />
        ) : savedItems.length === 0 && !saved.isPending ? (
          <EmptyState icon="bookmark" title="Nothing saved yet" description="Save videos and reading from a lesson's Videos list, then add them here." animated={false} />
        ) : (
          <div className="app-stack app-stack--sm">
            {savedItems.map((x) => (
              <TopicRow
                key={x.resource.resource_id}
                title={x.resource.title}
                meta={[x.resource.type === "video" ? "Lecture" : x.resource.type === "practice" ? "Practice" : "Reading", x.resource.source.name, x.resource.type === "video" ? dataLabel(x.resource.duration_seconds) : null].filter(Boolean).join(" · ")}
                icon={x.resource.type === "video" ? "play" : x.resource.type === "practice" ? "target" : "book-open"}
                tone={x.resource.type === "video" ? "coral" : "primary"}
                action={
                  inList.has(x.resource.resource_id) ? (
                    <Chip selected icon="check">Added</Chip>
                  ) : (
                    <Button size="sm" variant="secondary" loading={busy(x.resource.resource_id)} onClick={() => add.mutate({ kind: "resource", resource_id: x.resource.resource_id, topic_id: x.topic_id ?? null })}>Add</Button>
                  )
                }
              />
            ))}
          </div>
        )
      ) : tab === "topic" ? (
        <div className="app-stack app-stack--sm">
          <SegmentedControl
            label="Step"
            fullWidth
            value={step}
            onChange={(v) => setStep(v as typeof step)}
            options={[
              { value: "lesson", label: "Lesson" },
              { value: "quiz", label: "Topic check" },
              { value: "revision", label: "Revision" },
            ]}
          />
          {!goalId ? (
            <EmptyState icon="map" title="No roadmap yet" description="Set a goal to add its topics here." animated={false} />
          ) : roadmap.error ? (
            <ErrorNotice error={roadmap.error} onRetry={() => roadmap.refetch()} />
          ) : (
            roadmap.data?.modules.map((m) => (
              <section key={m.id} className="app-stack app-stack--sm" aria-label={m.title}>
                <h3 className="app-caption app-muted app-p" style={{ fontWeight: 700 }}>{m.title}</h3>
                {m.topics.map((t) => (
                  <TopicRow
                    key={t.id}
                    title={t.title}
                    meta={`${t.estimated_minutes} min · ${t.status}`}
                    icon={step === "lesson" ? "graduation-cap" : step === "quiz" ? "circle-check" : "layers"}
                    tone="lilac"
                    action={<Button size="sm" variant="secondary" loading={busy(t.id)} onClick={() => add.mutate({ kind: step, topic_id: t.id })}>Add</Button>}
                  />
                ))}
              </section>
            ))
          )}
        </div>
      ) : (
        <form
          className="app-stack app-stack--sm"
          onSubmit={(e) => {
            e.preventDefault();
            const minutes = Number(task.minutes);
            add.mutate({ kind: "task", title: task.title.trim(), minutes: Number.isInteger(minutes) && minutes > 0 ? Math.min(minutes, 1440) : null, note: task.note.trim() || null });
          }}
        >
          <Input label="Task" value={task.title} onChange={(e) => setTask({ ...task, title: e.target.value })} placeholder="e.g. Solve 10 array problems" maxLength={300} />
          <Input label="Minutes (optional)" type="number" inputMode="numeric" min={1} max={1440} value={task.minutes} onChange={(e) => setTask({ ...task, minutes: e.target.value })} />
          <Input label="Note (optional)" value={task.note} onChange={(e) => setTask({ ...task, note: e.target.value })} maxLength={1000} />
          <Button type="submit" fullWidth disabled={!task.title.trim()} loading={add.isPending}>Add task</Button>
        </form>
      )}
    </AppSheet>
  );
}

function EditSheet({ open, onClose, pl }: { open: boolean; onClose: () => void; pl: PlaylistDetail }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const [title, setTitle] = useState(pl.title);
  const [description, setDescription] = useState(pl.description ?? "");
  const [confirm, setConfirm] = useState(false);

  const save = useMutation({
    mutationFn: () => mutations.updatePlaylist(pl.id, { title: title.trim(), description: description.trim() || null }),
    onSuccess: (d) => {
      qc.setQueryData(qk.playlist(pl.id), d);
      qc.invalidateQueries({ queryKey: qk.playlists, exact: true });
      toast("Saved");
      onClose();
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const remove = useMutation({
    mutationFn: () => mutations.deletePlaylist(pl.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.playlists });
      toast("Playlist deleted");
      router.replace("/playlists");
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });

  return (
    <AppSheet open={open} title="Playlist settings" onClose={onClose}>
      <Input label="Name" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
      <Input label="Description" multiline rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} />
      <Button fullWidth disabled={!title.trim()} loading={save.isPending} onClick={() => save.mutate()}>Save</Button>
      {confirm ? (
        <NoticeBanner tone="error" title="Delete this playlist?">
          <div className="app-stack app-stack--sm">
            <span>The playlist goes, and any study group stops seeing it. The videos and topics in it stay where they are.</span>
            <div className="app-row" style={{ gap: 8 }}>
              <Button size="sm" variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>Delete</Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>Keep it</Button>
            </div>
          </div>
        </NoticeBanner>
      ) : (
        <Button variant="ghost" fullWidth onClick={() => setConfirm(true)}>Delete playlist</Button>
      )}
    </AppSheet>
  );
}
