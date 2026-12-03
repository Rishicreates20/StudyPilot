"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Input, Skeleton, Switch } from "@/components/ds";
import { useToast } from "@/components/providers/toast";
import { AppSheet } from "@/components/shell/sheet";
import { api, unwrap } from "@/lib/api/client";
import { errorMessage } from "@/lib/api/errors";
import { qk, useShareLink } from "@/lib/api/queries";
import type { Goal } from "@/lib/api/types";
import { mutations } from "@/lib/mutations";
import { ShareCardView } from "./share-card";

/** Create, copy, preview and turn off the public progress card for one goal. */
export function ShareSheet({ goal, open, onClose }: { goal: Goal; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const link = useShareLink(open ? goal.id : undefined);
  const [showName, setShowName] = useState(true);
  const current = link.data ?? null;
  const preview = useQuery({
    queryKey: ["share-card", current?.token, current?.show_name],
    enabled: !!current,
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/public/share/{token}", {
          params: { path: { token: current!.token } },
          headers: { "X-StudyPilot-Preview": "1" },
        }),
      ),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: qk.shareLinks(goal.id) });
  const create = useMutation({
    mutationFn: (name: boolean) => mutations.shareGoal(goal.id, name),
    onSuccess: (l) => {
      qc.setQueryData(qk.shareLinks(goal.id), l);
      qc.invalidateQueries({ queryKey: ["share-card"] });
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const stop = useMutation({
    mutationFn: () => mutations.stopSharing(current!.id),
    onSuccess: () => {
      qc.setQueryData(qk.shareLinks(goal.id), null);
      refresh();
      toast("Link turned off");
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });

  async function share() {
    if (!current) return;
    const text = `My progress on ${goal.title} with StudyPilot`;
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({ title: "StudyPilot progress", text, url: current.url });
        return;
      }
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(current.url);
      toast("Link copied");
    } catch {
      toast({ tone: "error", message: "Couldn't copy. Select the link and copy it instead." });
    }
  }

  return (
    <AppSheet
      open={open}
      title="Share your progress"
      onClose={onClose}
      footer={
        current
          ? [
              <Button key="s" variant="ghost" loading={stop.isPending} onClick={() => stop.mutate()}>Stop sharing</Button>,
              <Button key="c" icon="share" onClick={share}>Share link</Button>,
            ]
          : [
              <Button key="x" variant="secondary" onClick={onClose}>Cancel</Button>,
              <Button key="m" icon="link" loading={create.isPending} onClick={() => create.mutate(showName)}>Create link</Button>,
            ]
      }
    >
      {link.isPending ? (
        <Skeleton height={120} radius="var(--radius-lg)" />
      ) : current ? (
        <div className="app-stack">
          <Input label="Anyone with this link can see the card" value={current.url} readOnly icon="link" onFocus={(e) => e.currentTarget.select()} />
          <Switch
            label="Show my first name"
            checked={current.show_name}
            onChange={(on) => create.mutate(on)}
          />
          <p className="app-caption app-muted app-p">
            {current.view_count ? `Opened ${current.view_count} ${current.view_count === 1 ? "time" : "times"}. ` : ""}
            It shows your progress, streak and modules. Never your email, notes or quiz answers.
          </p>
          {preview.data ? <ShareCardView card={preview.data} compact /> : <Skeleton height={280} radius="var(--radius-xl)" />}
        </div>
      ) : (
        <div className="app-stack">
          <p className="app-p">
            Make a link to a card that shows your progress on <strong>{goal.title}</strong>: topics done, your streak and
            each module. Friends don&apos;t need an account to see it, and you can turn the link off at any time.
          </p>
          <Switch label="Show my first name" checked={showName} onChange={setShowName} />
        </div>
      )}
    </AppSheet>
  );
}
