"use client";

import { useQuery } from "@tanstack/react-query";
import { EmptyState, NoticeBanner, SourceCard } from "@/components/ds";
import { AppSheet } from "@/components/shell/sheet";
import { ErrorNotice } from "@/components/shell/states";
import { api, unwrap } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { qk } from "@/lib/api/queries";
import type { Language } from "@/lib/api/types";
import { duration } from "@/lib/format";
import { degradedNote } from "@/lib/limits";

/** Ranked videos for a topic (live search), opened on the provider's site. */
export function VideosSheet({ open, onClose, topicId, language }: { open: boolean; onClose: () => void; topicId: string; language: Language }) {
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
          {res.data.results.map((v) => (
            <SourceCard
              key={v.resource_id}
              type="video"
              title={v.title}
              meta={v.badges.find((b) => b.startsWith("Official")) ?? v.creator_name ?? v.source.name}
              duration={duration(v.duration_seconds)}
              href={v.canonical_url}
            />
          ))}
          <p className="app-caption app-muted app-p">Opens on {res.data.results[0]?.source.code === "youtube" || res.data.results[0]?.canonical_url.includes("youtube.com") ? "YouTube" : "the provider's site"}.</p>
        </div>
      )}
    </AppSheet>
  );
}
