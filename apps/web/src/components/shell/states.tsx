"use client";

import { Button, Card, NoticeBanner, Skeleton, SourceCard } from "@/components/ds";
import { errorMessage } from "@/lib/api/errors";

/** Skeleton blocks in the shape of a screen: never a spinner over content. */
export function ScreenSkeleton({ rows = 3, hero = true }: { rows?: number; hero?: boolean }) {
  return (
    <div className="app-stack" aria-busy="true" aria-label="Loading">
      {hero ? <Skeleton height={180} radius="var(--radius-2xl)" /> : null}
      {Array.from({ length: rows }, (_, i) => (
        <Card key={i} surface="outlined" padding="sm">
          <div className="app-stack app-stack--sm">
            <Skeleton width="60%" height={18} />
            <Skeleton width="85%" height={14} />
          </div>
        </Card>
      ))}
    </div>
  );
}

export function SourceSkeletons({ count = 3, type = "note" as const }: { count?: number; type?: "note" | "quiz" | "video" | "link" | "assignment" }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <SourceCard key={i} type={type} placeholder />
      ))}
    </>
  );
}

/** An error that interrupts (role="alert"), saying what failed and offering a retry. */
export function ErrorNotice({ error, title, onRetry }: { error: unknown; title?: string; onRetry?: () => void }) {
  return (
    <NoticeBanner tone="error" title={title ?? "That didn't load"}>
      <div className="app-stack app-stack--sm">
        <span>{errorMessage(error)}</span>
        {onRetry ? (
          <div>
            <Button size="sm" variant="secondary" icon="refresh-cw" onClick={onRetry}>
              Try again
            </Button>
          </div>
        ) : null}
      </div>
    </NoticeBanner>
  );
}
