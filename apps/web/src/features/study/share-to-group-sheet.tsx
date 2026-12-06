"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, EmptyState, Input, Switch, TopicRow } from "@/components/ds";
import { useToast } from "@/components/providers/toast";
import { AppSheet } from "@/components/shell/sheet";
import { ErrorNotice } from "@/components/shell/states";
import { errorMessage } from "@/lib/api/errors";
import { qk, useGroups } from "@/lib/api/queries";
import { plural } from "@/lib/format";
import { mutations } from "@/lib/mutations";

export type ShareTarget = { kind: "roadmap"; goalId: string; title: string } | { kind: "playlist"; playlistId: string; title: string };

/** Share a roadmap or a playlist with one of the learner's study groups (read-only, progress and copies optional). */
export function ShareToGroupSheet({ open, onClose, target }: { open: boolean; onClose: () => void; target: ShareTarget }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const groups = useGroups();
  const [showProgress, setShowProgress] = useState(true);
  const [allowCopy, setAllowCopy] = useState(true);
  const [note, setNote] = useState("");

  const share = useMutation({
    mutationFn: (groupId: string) =>
      mutations.shareWithGroup(groupId, {
        kind: target.kind,
        goal_id: target.kind === "roadmap" ? target.goalId : null,
        playlist_id: target.kind === "playlist" ? target.playlistId : null,
        show_progress: showProgress,
        allow_copy: allowCopy,
        note: note.trim() || null,
      }),
    onSuccess: (s) => {
      qc.invalidateQueries({ queryKey: qk.groups });
      toast({ message: "Shared with the group", actionLabel: "Open group", onAction: () => router.push(`/groups/${s.group_id}`) });
      onClose();
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });

  return (
    <AppSheet open={open} title={`Share “${target.title}”`} onClose={onClose}>
      <p className="app-p app-muted">Group members see a read-only copy. You can stop sharing at any time.</p>
      <div>
        <Switch label="Show my progress" description={target.kind === "roadmap" ? "Topics done and mastery" : "Which items are done"} checked={showProgress} onChange={setShowProgress} />
        <Switch label="Let members copy it" description={target.kind === "roadmap" ? "They get the same plan as a new goal, without your progress" : "They get their own copy of this playlist"} checked={allowCopy} onChange={setAllowCopy} />
      </div>
      <Input label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. My plan for the mid-terms" maxLength={500} />
      {groups.error ? <ErrorNotice error={groups.error} onRetry={() => groups.refetch()} /> : null}
      {groups.data?.length ? (
        <div className="app-stack app-stack--sm">
          {groups.data.map((g) => (
            <TopicRow
              key={g.id}
              title={g.name}
              meta={plural(g.member_count, "member")}
              icon="users"
              tone="sage"
              action={<Button size="sm" loading={share.isPending && share.variables === g.id} onClick={() => share.mutate(g.id)}>Share</Button>}
            />
          ))}
        </div>
      ) : groups.isPending ? null : (
        <EmptyState icon="users" title="No study groups yet" description="Make a group for your class, or join one with an invite code." actionLabel="Go to groups" onAction={() => router.push("/groups")} animated={false} />
      )}
    </AppSheet>
  );
}
