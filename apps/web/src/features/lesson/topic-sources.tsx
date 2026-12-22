"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, SourceCard } from "@/components/ds";
import { AddSourceSheet } from "@/features/add-source-sheet";
import { sourceCardProps } from "@/features/sources";
import { useTopicSources } from "@/lib/api/queries";
import { useLowData } from "@/lib/low-data";

/** The learner's own notes, videos and links filed under this topic, on its lesson page. */
export function TopicSources({ topicId, goalId }: { topicId: string; goalId?: string | null }) {
  const router = useRouter();
  const lowData = useLowData();
  const sources = useTopicSources(topicId);
  const [addOpen, setAddOpen] = useState(false);
  return (
    <section className="app-stack app-stack--sm app-topic-sources" aria-label="Your sources for this topic">
      <h2 className="title" style={{ margin: 0 }}>Your notes and links</h2>
      {sources.data?.length ? (
        sources.data.map((d) => {
          const props = sourceCardProps(d, { thumbnails: !lowData.on });
          return d.external_url ? (
            <SourceCard key={d.id} {...props} title={d.title} onClick={() => window.open(d.external_url!, "_blank", "noopener")} />
          ) : (
            <SourceCard key={d.id} {...props} title={d.title} onClick={() => router.push(d.status === "ready" || d.status === "partial" ? `/vault/${d.id}` : "/vault")} />
          );
        })
      ) : (
        <p className="app-p app-muted">{sources.error ? "We couldn't load your sources for this topic." : "Keep your notes, videos and links for this topic here."}</p>
      )}
      <div>
        <Button size="sm" variant="secondary" icon="plus" onClick={() => setAddOpen(true)}>Add a note or link</Button>
      </div>
      <AddSourceSheet key={String(addOpen)} open={addOpen} initialKind="link" initialPlace={{ topic_id: topicId, goal_id: goalId ?? null }} onClose={() => setAddOpen(false)} />
    </section>
  );
}
