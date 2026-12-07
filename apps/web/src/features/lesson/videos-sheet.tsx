"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { EmptyState, IconButton, NoticeBanner, SourceCard } from "@/components/ds";
import { useToast } from "@/components/providers/toast";
import { AddToPlaylistSheet } from "@/features/study/add-to-playlist-sheet";
import { AppSheet } from "@/components/shell/sheet";
import { ErrorNotice } from "@/components/shell/states";
import { api, unwrap } from "@/lib/api/client";
import { errorMessage, isApiError } from "@/lib/api/errors";
import { qk } from "@/lib/api/queries";
import type { Language, Resource } from "@/lib/api/types";
import { duration } from "@/lib/format";
import { degradedNote } from "@/lib/limits";
import { dataLabel, useLowData, WATCH_LATER } from "@/lib/low-data";
import { mutations } from "@/lib/mutations";

/** Ranked videos for a topic (live search), opened on the provider's site. Each shows a rough data estimate and can
 * go into a playlist; in low-data mode, "Watch on Wi-Fi" saves it for later instead. */
export function VideosSheet({ open, onClose, topicId, language }: { open: boolean; onClose: () => void; topicId: string; language: Language }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { on: lowData } = useLowData();
  const [adding, setAdding] = useState<Resource | null>(null);
  const later = useMutation({
    mutationFn: (v: Resource) => mutations.saveResource(v.resource_id, WATCH_LATER, topicId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.library });
      toast(`Saved to “${WATCH_LATER}” in your library`);
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const res = useQuery({
    queryKey: qk.resources(topicId, language),
    enabled: open,
    retry: false,
    staleTime: 10 * 60_000,
    // Ranked for this topic; the learner's language is already a ranking signal. Filtering by language would hide
    // videos whose language YouTube doesn't state, so only the type is filtered here.
    queryFn: () => unwrap(api.GET("/api/v1/resources/recommendations", { params: { query: { topic_id: topicId, type: ["video"], limit: 6 } } })),
  });
  return (
    <AppSheet open={open} title="Videos for this topic" onClose={onClose}>
      {res.isPending ? (
        <>
          <SourceCard type="video" placeholder />
          <SourceCard type="video" placeholder />
        </>
      ) : res.error ? (
        isApiError(res.error, "RESOURCES_NOT_CONFIGURED") ? (
          <NoticeBanner tone="info">Video search isn&apos;t switched on for this StudyPilot yet.</NoticeBanner>
        ) : (
          <ErrorNotice error={res.error} onRetry={() => res.refetch()} />
        )
      ) : res.data.results.length === 0 ? (
        <EmptyState icon="search" title="No videos found" description="Try another language, or save a link you like to your Vault." animated={false} />
      ) : (
        <div className="app-stack app-stack--sm">
          {res.data.degraded ? <NoticeBanner tone="info">{degradedNote(res.data.degraded_reason)}</NoticeBanner> : null}
          {lowData ? (
            <NoticeBanner tone="info" icon="wifi-off" title="Low-data mode">
              Videos only load when you open them. Pick 144p in the player to use about a sixth of the data shown, or save one to watch on Wi-Fi.
            </NoticeBanner>
          ) : null}
          {res.data.results.map((v) => (
            <SourceCard
              key={v.resource_id}
              type="video"
              title={v.title}
              meta={v.badges.find((b) => b.startsWith("Official")) ?? v.creator_name ?? v.source.name}
              duration={duration(v.duration_seconds)}
              detail={dataLabel(v.duration_seconds)}
              action={
                <span className="app-row" style={{ gap: 2 }}>
                  {lowData ? (
                    <IconButton icon="bookmark" label={`Watch “${v.title}” later on Wi-Fi`} disabled={later.isPending} onClick={() => later.mutate(v)} />
                  ) : null}
                  <IconButton icon="list-video" label={`Add “${v.title}” to a playlist`} onClick={() => setAdding(v)} />
                  <IconButton icon="arrow-up-right" label={`Open “${v.title}”`} onClick={() => window.open(v.canonical_url, "_blank", "noopener")} />
                </span>
              }
            />
          ))}
          <p className="app-caption app-muted app-p">Opens on {res.data.results[0]?.source.code === "youtube" || res.data.results[0]?.canonical_url.includes("youtube.com") ? "YouTube" : "the provider's site"}.</p>
        </div>
      )}
      {adding ? (
        <AddToPlaylistSheet open onClose={() => setAdding(null)} item={{ kind: "resource", resource_id: adding.resource_id, topic_id: topicId }} label={adding.title} />
      ) : null}
    </AppSheet>
  );
}
