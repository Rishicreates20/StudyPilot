"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, EmptyState, IconButton, Input, TopBar, TopicRow } from "@/components/ds";
import { useToast } from "@/components/providers/toast";
import { Frame, Nav } from "@/components/shell/frame";
import { AppSheet } from "@/components/shell/sheet";
import { ErrorNotice, ScreenSkeleton } from "@/components/shell/states";
import { ROLE_LABEL } from "@/features/study/groups";
import { errorMessage } from "@/lib/api/errors";
import { qk, useGroups } from "@/lib/api/queries";
import { plural } from "@/lib/format";
import { mutations } from "@/lib/mutations";

function GroupsScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const groups = useGroups();
  const invite = params.get("join") ?? "";
  const [sheet, setSheet] = useState<"new" | "join" | null>(invite ? "join" : null);

  return (
    <Frame>
      <TopBar
        title="Study groups"
        onBack={() => router.push("/profile")}
        backLabel="Back to profile"
        actions={<IconButton icon="plus" label="New group" variant="secondary" onClick={() => setSheet("new")} />}
      />
      <main className="app-main">
        <p className="app-p app-muted">Study with classmates or a mentor: share a roadmap or a playlist, see each other&apos;s plans and copy what helps.</p>
        {groups.isPending ? (
          <ScreenSkeleton hero={false} />
        ) : groups.error ? (
          <ErrorNotice error={groups.error} title="Couldn't load your groups" onRetry={() => groups.refetch()} />
        ) : groups.data.length === 0 ? (
          <EmptyState illustration="mentor" title="No groups yet" description="Make a group for your class and send the invite code, or join one you were invited to." actionLabel="New group" onAction={() => setSheet("new")} />
        ) : (
          <div className="app-stack app-stack--sm">
            {groups.data.map((g, i) => (
              <div key={g.id} className="sp-enter" style={{ ["--i" as string]: Math.min(i, 6) }}>
                <TopicRow
                  title={g.name}
                  meta={[plural(g.member_count, "member"), ROLE_LABEL[g.role], g.share_count ? `${g.share_count} shared` : null].filter(Boolean).join(" · ")}
                  icon="users"
                  tone={g.role === "owner" ? "sun" : g.role === "mentor" ? "lilac" : "sage"}
                  action={<IconButton icon="chevron-right" label={`Open ${g.name}`} onClick={() => router.push(`/groups/${g.id}`)} />}
                />
              </div>
            ))}
          </div>
        )}
        <Button variant="secondary" fullWidth icon="user-plus" onClick={() => setSheet("join")}>Join with an invite code</Button>
      </main>
      <Nav />
      <NewGroupSheet open={sheet === "new"} onClose={() => setSheet(null)} />
      <JoinSheet key={invite} open={sheet === "join"} initial={invite} onClose={() => setSheet(null)} />
    </Frame>
  );
}

function NewGroupSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const create = useMutation({
    mutationFn: () => mutations.createGroup({ name: name.trim(), description: description.trim() || null }),
    onSuccess: (g) => {
      qc.invalidateQueries({ queryKey: qk.groups });
      qc.setQueryData(qk.group(g.id), g);
      router.push(`/groups/${g.id}`);
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  return (
    <AppSheet open={open} title="New study group" onClose={onClose}>
      <form
        className="app-stack app-stack--sm"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) create.mutate();
        }}
      >
        <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Class 12 B · Physics" maxLength={80} />
        <Input label="What it's for (optional)" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Boards revision, Jan to Mar" maxLength={500} />
        <p className="app-caption app-muted app-p">You&apos;ll get an invite code to send. Members see each other&apos;s names, never their email.</p>
        <Button type="submit" fullWidth disabled={!name.trim()} loading={create.isPending}>Create group</Button>
      </form>
    </AppSheet>
  );
}

function JoinSheet({ open, onClose, initial }: { open: boolean; onClose: () => void; initial: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [code, setCode] = useState(initial);
  const [error, setError] = useState<string>();
  const join = useMutation({
    mutationFn: () => mutations.joinGroup(code.trim()),
    onSuccess: (g) => {
      qc.invalidateQueries({ queryKey: qk.groups });
      qc.setQueryData(qk.group(g.id), g);
      router.replace(`/groups/${g.id}`);
    },
    onError: (e) => setError(errorMessage(e)),
  });
  return (
    <AppSheet open={open} title="Join a study group" onClose={onClose}>
      <form
        className="app-stack app-stack--sm"
        onSubmit={(e) => {
          e.preventDefault();
          setError(undefined);
          if (code.trim().length >= 6) join.mutate();
        }}
      >
        <Input
          label="Invite code"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="8 letters and numbers"
          autoCapitalize="characters"
          autoComplete="off"
          maxLength={16}
          error={error}
          aria-invalid={!!error}
        />
        <Button type="submit" fullWidth disabled={code.trim().length < 6} loading={join.isPending}>Join group</Button>
      </form>
    </AppSheet>
  );
}

export default function GroupsPage() {
  return (
    <Suspense>
      <GroupsScreen />
    </Suspense>
  );
}
