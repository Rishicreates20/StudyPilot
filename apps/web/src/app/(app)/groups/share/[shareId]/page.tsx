"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Callout, MasteryBadge, NoticeBanner, Panel, Roadmap, TopBar, TopicRow } from "@/components/ds";
import { useToast } from "@/components/providers/toast";
import { Frame, Nav } from "@/components/shell/frame";
import { ErrorNotice, ScreenSkeleton } from "@/components/shell/states";
import { CATEGORY_ICON, CATEGORY_TONE } from "@/features/study/format";
import { errorMessage } from "@/lib/api/errors";
import { qk, useGroupShare } from "@/lib/api/queries";
import type { GroupShareView } from "@/lib/api/types";
import { minutesLabel, normaliseBand, plural } from "@/lib/format";
import { dataLabel } from "@/lib/low-data";
import { mutations } from "@/lib/mutations";

export default function SharedItemPage() {
  const { shareId } = useParams<{ shareId: string }>();
  const router = useRouter();
  const view = useGroupShare(shareId);
  const back = view.data ? `/groups/${view.data.share.group_id}` : "/groups";
  return (
    <Frame>
      <TopBar title={view.data?.share.title ?? "Shared"} onBack={() => router.push(back)} backLabel="Back to the group" />
      <main className="app-main">
        {view.isPending ? (
          <ScreenSkeleton />
        ) : view.error ? (
          <ErrorNotice error={view.error} title="Couldn't open this" onRetry={() => view.refetch()} />
        ) : (
          <SharedBody v={view.data} />
        )}
      </main>
      <Nav />
    </Frame>
  );
}

function SharedBody({ v }: { v: GroupShareView }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const s = v.share;

  const copy = useMutation({
    mutationFn: () => mutations.copyShare(s.id),
    onSuccess: (r) => {
      if (r.kind === "playlist") {
        qc.invalidateQueries({ queryKey: qk.playlists });
        toast("Copied to your playlists");
        router.push(`/playlists/${r.playlist_id}`);
      } else {
        qc.invalidateQueries();
        toast("Added as a new goal with this plan");
        router.push(`/roadmap?goal=${r.goal_id}`);
      }
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const remove = useMutation({
    mutationFn: () => mutations.unshare(s.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.group(s.group_id) });
      toast(s.is_yours ? "Stopped sharing" : "Removed from the group");
      router.replace(`/groups/${s.group_id}`);
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });

  const rm = v.roadmap;
  const pl = v.playlist;
  return (
    <>
      <Panel
        eyebrow={`${s.kind === "roadmap" ? "Roadmap" : "Playlist"} · ${s.is_yours ? "shared by you" : `shared by ${s.sharer_name}`}`}
        title={rm ? rm.goal_title : (pl?.title ?? s.title)}
        description={rm ? [rm.exam_target, `${plural(s.item_count, "topic")} · ${minutesLabel(rm.total_minutes)}`].filter(Boolean).join(" · ") : (pl?.description ?? undefined)}
        className="sp-enter"
      >
        {s.note ? <Callout tone="tip" title="Note">{s.note}</Callout> : null}
        {s.allow_copy && !s.is_yours ? (
          <Button size="lg" fullWidth icon="copy" loading={copy.isPending} onClick={() => copy.mutate()}>
            {s.kind === "roadmap" ? "Use this plan" : "Copy to my playlists"}
          </Button>
        ) : null}
        {s.progress_percent == null ? <p className="app-caption app-muted app-p">Progress isn&apos;t shared.</p> : null}
      </Panel>

      {rm ? (
        <Roadmap
          modules={rm.modules.map((m) => ({
            title: m.title,
            topics: m.topics.map((t) => ({
              title: t.title,
              minutes: t.estimated_minutes,
              status: (t.status ?? "upcoming") as "completed" | "active" | "upcoming",
            })),
          }))}
        />
      ) : null}
      {rm && s.show_progress ? (
        <section className="app-stack app-stack--sm">
          <h2 className="sp-display app-h2">Mastery</h2>
          {rm.modules.flatMap((m) => m.topics).filter((t) => t.band && t.band !== "not-assessed").map((t, i) => (
            <TopicRow key={i} title={t.title} meta={t.objective} icon="target" tone="primary" badge={<MasteryBadge band={normaliseBand(t.band)} showScore={false} />} />
          ))}
        </section>
      ) : null}

      {pl ? (
        <ol className="app-stack app-stack--sm" style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {pl.items.map((i) => (
            <li key={i.position}>
              <TopicRow
                title={i.title}
                meta={[i.category[0].toUpperCase() + i.category.slice(1), i.minutes ? minutesLabel(i.minutes) : null, i.resource?.source.name, i.category === "lecture" ? dataLabel(i.resource?.duration_seconds) : null, i.done ? "Done" : null]
                  .filter(Boolean)
                  .join(" · ")}
                icon={i.done ? "circle-check" : CATEGORY_ICON[i.category]}
                tone={i.done ? "sage" : CATEGORY_TONE[i.category]}
                action={i.resource ? <Button size="sm" variant="ghost" iconEnd="arrow-up-right" onClick={() => window.open(i.resource!.canonical_url, "_blank", "noopener")}>Open</Button> : undefined}
              />
            </li>
          ))}
        </ol>
      ) : null}

      {s.can_remove ? (
        confirm ? (
          <NoticeBanner tone="error" title={s.is_yours ? "Stop sharing this?" : "Remove this from the group?"}>
            <div className="app-stack app-stack--sm">
              <span>{s.is_yours ? "The group stops seeing it. Copies people already made stay theirs." : `${s.sharer_name}'s own copy isn't touched.`}</span>
              <div className="app-row" style={{ gap: 8 }}>
                <Button size="sm" variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>{s.is_yours ? "Stop sharing" : "Remove"}</Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button>
              </div>
            </div>
          </NoticeBanner>
        ) : (
          <Button variant="ghost" fullWidth onClick={() => setConfirm(true)}>{s.is_yours ? "Stop sharing" : "Remove from group"}</Button>
        )
      ) : null}
    </>
  );
}
