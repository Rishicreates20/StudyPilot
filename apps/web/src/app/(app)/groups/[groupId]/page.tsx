"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Badge, Button, Card, EmptyState, IconButton, Input, NoticeBanner, Panel, Switch, TopBar, TopicRow,
} from "@/components/ds";
import { useToast } from "@/components/providers/toast";
import { Frame, Nav } from "@/components/shell/frame";
import { AppSheet } from "@/components/shell/sheet";
import { ErrorNotice, ScreenSkeleton } from "@/components/shell/states";
import { formatCode, inviteLink, ROLE_LABEL } from "@/features/study/groups";
import { errorMessage } from "@/lib/api/errors";
import { qk, useGoals, useGroup, usePlaylists } from "@/lib/api/queries";
import type { GroupDetail } from "@/lib/api/types";
import { plural, relativeTime } from "@/lib/format";
import { mutations } from "@/lib/mutations";

type Member = GroupDetail["members"][number];

export default function GroupPage() {
  const { groupId } = useParams<{ groupId: string }>();
  const router = useRouter();
  const group = useGroup(groupId);
  const [shareOpen, setShareOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <Frame>
      <TopBar
        title={group.data?.name ?? "Study group"}
        onBack={() => router.push("/groups")}
        backLabel="Back to groups"
        actions={group.data ? <IconButton icon="settings" label="Group settings" variant="secondary" onClick={() => setSettingsOpen(true)} /> : null}
      />
      <main className="app-main">
        {group.isPending ? (
          <ScreenSkeleton />
        ) : group.error ? (
          <ErrorNotice error={group.error} title="Couldn't open this group" onRetry={() => group.refetch()} />
        ) : (
          <GroupBody g={group.data} onShare={() => setShareOpen(true)} />
        )}
      </main>
      {group.data ? (
        <div className="app-thumb">
          <Button size="lg" fullWidth icon="share" onClick={() => setShareOpen(true)}>Share with the group</Button>
        </div>
      ) : null}
      <Nav />
      {group.data ? (
        <>
          <ShareSomethingSheet open={shareOpen} onClose={() => setShareOpen(false)} g={group.data} />
          <SettingsSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} g={group.data} />
        </>
      ) : null}
    </Frame>
  );
}

function GroupBody({ g, onShare }: { g: GroupDetail; onShare: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [member, setMember] = useState<Member | null>(null);

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} copied`);
    } catch {
      toast({ tone: "error", message: "Couldn't copy. Select it and copy it yourself." });
    }
  }

  return (
    <>
      <Panel
        eyebrow={`${plural(g.member_count, "member")} · You're ${ROLE_LABEL[g.role].toLowerCase() === "owner" ? "the owner" : `a ${ROLE_LABEL[g.role].toLowerCase()}`}`}
        title={g.name}
        description={g.description ?? undefined}
        className="sp-enter"
      >
        {g.invite_code ? (
          <Card padding="sm">
            <div className="app-stack app-stack--sm">
              <span className="app-caption app-muted">Invite code</span>
              <strong style={{ fontSize: 24, letterSpacing: "0.08em" }}>{formatCode(g.invite_code)}</strong>
              {g.invites_open ? (
                <div className="app-row" style={{ gap: 8, flexWrap: "wrap" }}>
                  <Button size="sm" variant="secondary" icon="copy" onClick={() => copy(inviteLink(g.invite_code!), "Invite link")}>Copy invite link</Button>
                  <Button size="sm" variant="ghost" icon="copy" onClick={() => copy(g.invite_code!, "Code")}>Copy code</Button>
                </div>
              ) : (
                <span className="app-caption app-muted">New members can&apos;t join right now. Turn invites back on in settings.</span>
              )}
            </div>
          </Card>
        ) : null}
      </Panel>

      <section className="app-stack app-stack--sm">
        <h2 className="sp-display app-h2">Shared</h2>
        {g.shares.length === 0 ? (
          <EmptyState icon="share" title="Nothing shared yet" description="Share your roadmap or a playlist so others can follow along or copy it." actionLabel="Share something" onAction={onShare} animated={false} />
        ) : (
          g.shares.map((s) => (
            <TopicRow
              key={s.id}
              title={s.title}
              meta={[
                s.kind === "roadmap" ? "Roadmap" : "Playlist",
                s.is_yours ? "by you" : `by ${s.sharer_name}`,
                s.progress_percent != null ? `${s.progress_percent}% done` : null,
                plural(s.item_count, s.kind === "roadmap" ? "topic" : "item"),
              ].filter(Boolean).join(" · ")}
              icon={s.kind === "roadmap" ? "map" : "list-video"}
              tone={s.kind === "roadmap" ? "primary" : "lilac"}
              action={<IconButton icon="chevron-right" label={`Open ${s.title}`} onClick={() => router.push(`/groups/share/${s.id}`)} />}
            />
          ))
        )}
      </section>

      <section className="app-stack app-stack--sm">
        <h2 className="sp-display app-h2">Members</h2>
        {g.members.map((m) => (
          <TopicRow
            key={m.user_id}
            title={m.is_you ? `${m.name} (you)` : m.name}
            meta={`Joined ${relativeTime(m.joined_at).toLowerCase()}`}
            illustration={(m.avatar as "student") ?? "student"}
            badge={<Badge tone={m.role === "owner" ? "solid" : m.role === "mentor" ? "primary" : "neutral"}>{ROLE_LABEL[m.role]}</Badge>}
            action={g.permissions.manage && !m.is_you ? <IconButton icon="ellipsis" label={`Manage ${m.name}`} onClick={() => setMember(m)} /> : undefined}
          />
        ))}
        <p className="app-caption app-muted app-p">
          Owner: manages the group and members. Mentors: can see the invite code and remove shares. Everyone: shares their own roadmaps and playlists.
        </p>
      </section>
      {member ? <MemberSheet g={g} m={member} onClose={() => setMember(null)} /> : null}
    </>
  );
}

function MemberSheet({ g, m, onClose }: { g: GroupDetail; m: Member; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [confirm, setConfirm] = useState<"owner" | "remove" | null>(null);
  const done = (d?: GroupDetail) => {
    if (d) qc.setQueryData(qk.group(g.id), d);
    else qc.invalidateQueries({ queryKey: qk.group(g.id) });
    qc.invalidateQueries({ queryKey: qk.groups, exact: true });
    onClose();
  };
  const role = useMutation({
    mutationFn: (r: "owner" | "mentor" | "member") => mutations.setMemberRole(g.id, m.user_id, r),
    onSuccess: (d, r) => {
      toast(r === "owner" ? `${m.name} is now the owner` : `${m.name} is now a ${r}`);
      done(d);
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const remove = useMutation({
    mutationFn: () => mutations.removeMember(g.id, m.user_id),
    onSuccess: () => {
      toast(`${m.name} was removed`);
      done();
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  return (
    <AppSheet open title={m.name} onClose={onClose}>
      <p className="app-p app-muted">{ROLE_LABEL[m.role]} · joined {relativeTime(m.joined_at).toLowerCase()}</p>
      {confirm === "owner" ? (
        <NoticeBanner tone="info" title={`Make ${m.name} the owner?`}>
          <div className="app-stack app-stack--sm">
            <span>They&apos;ll manage the group and members. You&apos;ll stay as a mentor.</span>
            <div className="app-row" style={{ gap: 8 }}>
              <Button size="sm" loading={role.isPending} onClick={() => role.mutate("owner")}>Make owner</Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
            </div>
          </div>
        </NoticeBanner>
      ) : confirm === "remove" ? (
        <NoticeBanner tone="error" title={`Remove ${m.name}?`}>
          <div className="app-stack app-stack--sm">
            <span>Everything they shared with the group is unshared. They can join again only with the invite code.</span>
            <div className="app-row" style={{ gap: 8 }}>
              <Button size="sm" variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>Remove</Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
            </div>
          </div>
        </NoticeBanner>
      ) : (
        <div className="app-stack app-stack--sm">
          {m.role === "member" ? (
            <Button fullWidth variant="secondary" icon="graduation-cap" loading={role.isPending} onClick={() => role.mutate("mentor")}>Make mentor</Button>
          ) : (
            <Button fullWidth variant="secondary" icon="user" loading={role.isPending} onClick={() => role.mutate("member")}>Make member</Button>
          )}
          <Button fullWidth variant="secondary" icon="shield-check" onClick={() => setConfirm("owner")}>Make owner</Button>
          <Button fullWidth variant="ghost" icon="trash-2" onClick={() => setConfirm("remove")}>Remove from group</Button>
        </div>
      )}
    </AppSheet>
  );
}

function ShareSomethingSheet({ open, onClose, g }: { open: boolean; onClose: () => void; g: GroupDetail }) {
  const qc = useQueryClient();
  const toast = useToast();
  const goals = useGoals();
  const lists = usePlaylists();
  const [showProgress, setShowProgress] = useState(true);
  const [allowCopy, setAllowCopy] = useState(true);
  const shared = new Set(g.shares.filter((s) => s.is_yours).map((s) => s.title + s.kind));

  const share = useMutation({
    mutationFn: (t: { kind: "roadmap"; id: string } | { kind: "playlist"; id: string }) =>
      mutations.shareWithGroup(g.id, {
        kind: t.kind,
        goal_id: t.kind === "roadmap" ? t.id : null,
        playlist_id: t.kind === "playlist" ? t.id : null,
        show_progress: showProgress,
        allow_copy: allowCopy,
      }),
    onSuccess: (s) => {
      qc.invalidateQueries({ queryKey: qk.group(g.id) });
      qc.invalidateQueries({ queryKey: qk.groups, exact: true });
      toast(`Shared “${s.title}”`);
      onClose();
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const roadmaps = (goals.data ?? []).filter((x) => x.active_roadmap_id && x.status !== "archived");
  const playlists = lists.data ?? [];

  return (
    <AppSheet open={open} title="Share with the group" onClose={onClose}>
      <div>
        <Switch label="Show my progress" description="What you've finished, and topic mastery" checked={showProgress} onChange={setShowProgress} />
        <Switch label="Let members copy it" description="They get their own copy, without your progress" checked={allowCopy} onChange={setAllowCopy} />
      </div>
      {roadmaps.length + playlists.length === 0 && !goals.isPending && !lists.isPending ? (
        <EmptyState icon="map" title="Nothing to share yet" description="Make a roadmap or a playlist first." animated={false} />
      ) : null}
      {roadmaps.length ? <h3 className="app-caption app-muted app-p" style={{ fontWeight: 700 }}>Roadmaps</h3> : null}
      {roadmaps.map((x) => (
        <TopicRow
          key={x.id}
          title={x.title}
          meta={shared.has(x.title + "roadmap") ? "Already shared · sharing again updates it" : `${x.daily_minutes} min a day`}
          icon="map"
          tone="primary"
          action={<Button size="sm" variant="secondary" loading={share.isPending && share.variables?.id === x.id} onClick={() => share.mutate({ kind: "roadmap", id: x.id })}>Share</Button>}
        />
      ))}
      {playlists.length ? <h3 className="app-caption app-muted app-p" style={{ fontWeight: 700 }}>Playlists</h3> : null}
      {playlists.map((p) => (
        <TopicRow
          key={p.id}
          title={p.title}
          meta={shared.has(p.title + "playlist") ? "Already shared · sharing again updates it" : plural(p.item_count, "item")}
          icon="list-video"
          tone="lilac"
          action={<Button size="sm" variant="secondary" loading={share.isPending && share.variables?.id === p.id} onClick={() => share.mutate({ kind: "playlist", id: p.id })}>Share</Button>}
        />
      ))}
    </AppSheet>
  );
}

function SettingsSheet({ open, onClose, g }: { open: boolean; onClose: () => void; g: GroupDetail }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(g.name);
  const [description, setDescription] = useState(g.description ?? "");
  const [confirm, setConfirm] = useState(false);
  const owner = g.permissions.manage;

  const update = useMutation({
    mutationFn: (body: Parameters<typeof mutations.updateGroup>[1]) => mutations.updateGroup(g.id, body),
    onSuccess: (d, body) => {
      qc.setQueryData(qk.group(g.id), d);
      qc.invalidateQueries({ queryKey: qk.groups, exact: true });
      toast(body.new_invite_code ? "New invite code made. The old one no longer works." : "Saved");
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const leaveOrDelete = useMutation({
    mutationFn: () => (owner ? mutations.deleteGroup(g.id) : mutations.leaveGroup(g.id)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.groups });
      toast(owner ? "Group deleted" : "You left the group");
      router.replace("/groups");
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });

  return (
    <AppSheet open={open} title={owner ? "Group settings" : "Leave group"} onClose={onClose}>
      {owner ? (
        <div className="app-stack app-stack--sm">
          <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          <Input label="Description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
          <Button fullWidth disabled={!name.trim()} loading={update.isPending && !!update.variables?.name} onClick={() => update.mutate({ name: name.trim(), description: description.trim() || null })}>Save</Button>
          <Switch label="Allow new members" description="Anyone with the invite code can join" checked={g.invites_open} onChange={(on) => update.mutate({ invites_open: on })} />
          <Button fullWidth variant="secondary" icon="refresh-cw" loading={update.isPending && !!update.variables?.new_invite_code} onClick={() => update.mutate({ new_invite_code: true })}>Make a new invite code</Button>
        </div>
      ) : (
        <p className="app-p app-muted">You&apos;ll stop seeing this group, and anything you shared with it is unshared.</p>
      )}
      {confirm ? (
        <NoticeBanner tone="error" title={owner ? "Delete this group?" : "Leave this group?"}>
          <div className="app-stack app-stack--sm">
            <span>{owner ? "Everyone loses access to the group and what was shared in it. Their own roadmaps and playlists stay theirs." : "You can join again with the invite code."}</span>
            <div className="app-row" style={{ gap: 8 }}>
              <Button size="sm" variant="danger" loading={leaveOrDelete.isPending} onClick={() => leaveOrDelete.mutate()}>{owner ? "Delete group" : "Leave"}</Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button>
            </div>
          </div>
        </NoticeBanner>
      ) : (
        <Button variant="ghost" fullWidth icon={owner ? "trash-2" : "log-out"} onClick={() => setConfirm(true)}>{owner ? "Delete group" : "Leave group"}</Button>
      )}
      {owner ? <p className="app-caption app-muted app-p">To leave a group you own, make someone else the owner first (tap ··· next to them).</p> : null}
    </AppSheet>
  );
}
