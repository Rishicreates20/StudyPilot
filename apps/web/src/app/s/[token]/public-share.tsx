"use client";

import { useQuery } from "@tanstack/react-query";
import { Button, EmptyState, Skeleton, TopBar } from "@/components/ds";
import { Frame } from "@/components/shell/frame";
import { ShareCardView } from "@/features/share-card";
import { api, unwrap } from "@/lib/api/client";
import { isNotFound } from "@/lib/api/errors";

export function PublicShare({ token }: { token: string }) {
  const card = useQuery({
    queryKey: ["public-share", token],
    retry: (n, e) => !isNotFound(e) && n < 2,
    queryFn: () => unwrap(api.GET("/api/v1/public/share/{token}", { params: { path: { token } } })),
  });
  return (
    <Frame>
      <TopBar title="Progress card" />
      <main className="app-main">
        {card.isPending ? (
          <>
            <Skeleton height={220} radius="var(--radius-xl)" />
            <Skeleton height={96} radius="var(--radius-lg)" />
          </>
        ) : card.data ? (
          <div className="sp-enter">
            <ShareCardView card={card.data} />
          </div>
        ) : (
          <EmptyState
            illustration="plane"
            title="This card isn't available"
            description="The link may be wrong, or its owner turned sharing off."
          />
        )}
      </main>
      <div className="app-thumb">
        <Button size="lg" fullWidth variant="sun" iconEnd="chevron-right" href="/">
          Start your own roadmap
        </Button>
      </div>
    </Frame>
  );
}
