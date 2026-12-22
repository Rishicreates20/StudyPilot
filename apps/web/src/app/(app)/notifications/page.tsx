"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Card, Chip, EmptyState, Illustration, Input, NotificationItem, Skeleton, Switch, TopBar } from "@/components/ds";
import type { IllustrationName } from "@/components/ds";
import { useToast } from "@/components/providers/toast";
import { Frame, Nav } from "@/components/shell/frame";
import { ErrorNotice } from "@/components/shell/states";
import { api, unwrap } from "@/lib/api/client";
import { errorMessage } from "@/lib/api/errors";
import { qk, useMe, useNotifications } from "@/lib/api/queries";
import type { Notification } from "@/lib/api/types";
import { relativeTime } from "@/lib/format";
import { mutations } from "@/lib/mutations";

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
type Day = (typeof DAYS)[number];

const ART: Record<string, IllustrationName> = {
  document_ready: "notebook",
  document_failed: "notebook",
  roadmap_ready: "plane",
  export_ready: "book",
  cards_due: "cards",
  reminder: "clock",
  streak: "trophy",
  recommendation: "bulb",
  system: "bell",
};

function hrefFor(n: Notification): string | null {
  const d = n.data as Record<string, string | undefined>;
  if (n.kind === "cards_due") return "/review";
  if (n.kind === "reminder") return d.topic_id ? `/learn/${d.topic_id}` : "/today";
  if (n.kind === "roadmap_ready") return d.goal_id ? `/roadmap?goal=${d.goal_id}` : "/roadmap";
  if (n.kind.startsWith("document")) return "/vault";
  if (n.kind === "export_ready") return "/profile";
  if (d.topic_id) return `/learn/${d.topic_id}`;
  return null;
}

function isToday(iso: string) {
  const t = new Date(iso);
  const n = new Date();
  return t.getFullYear() === n.getFullYear() && t.getMonth() === n.getMonth() && t.getDate() === n.getDate();
}

export default function NotificationsPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const list = useNotifications();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: qk.notifications });
    qc.invalidateQueries({ queryKey: qk.unread });
  };
  const markOne = useMutation({
    mutationFn: (id: string) => unwrap(api.PATCH("/api/v1/notifications/{notification_id}", { params: { path: { notification_id: id } }, body: { read: true } })),
    onSuccess: refresh,
  });
  const readAll = useMutation({ mutationFn: () => unwrap(api.POST("/api/v1/notifications/read-all")), onSuccess: refresh, onError: (e) => toast({ tone: "error", message: errorMessage(e) }) });
  const clearAll = useMutation({ mutationFn: () => unwrap(api.DELETE("/api/v1/notifications")), onSuccess: refresh, onError: (e) => toast({ tone: "error", message: errorMessage(e) }) });

  const items = list.data ?? [];
  const today = items.filter((n) => isToday(n.created_at));
  const earlier = items.filter((n) => !isToday(n.created_at));
  const unread = items.some((n) => !n.read_at);

  const row = (n: Notification) => {
    const href = hrefFor(n);
    return (
      <NotificationItem
        key={n.id}
        unread={!n.read_at}
        illustration={ART[n.kind] ?? "bell"}
        title={n.title}
        body={n.body ?? undefined}
        time={relativeTime(n.created_at)}
        onClick={() => {
          if (!n.read_at) markOne.mutate(n.id);
          if (href) router.push(href);
        }}
      />
    );
  };
  const head = (t: string, extra?: React.ReactNode) => (
    <div className="app-row app-row--between" style={{ margin: "8px 4px 0" }}>
      <h2 className="sp-display app-h2" style={{ margin: 0 }}>{t}</h2>
      {extra}
    </div>
  );

  return (
    <Frame>
      <TopBar
        title="Notifications"
        onBack={() => router.push("/today")}
        backLabel="Back to Today"
        actions={items.length ? <Button variant="ghost" size="sm" loading={clearAll.isPending} onClick={() => clearAll.mutate()}>Clear all</Button> : null}
      />
      <main className="app-main app-main--tight">
        <ReminderCard />
        {list.isPending ? (
          <>
            <Skeleton height={72} radius="var(--radius-lg)" />
            <Skeleton height={72} radius="var(--radius-lg)" />
          </>
        ) : list.error ? (
          <ErrorNotice error={list.error} onRetry={() => list.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState illustration="bell" title="You're all caught up" description="We'll let you know when cards are due or a lesson is waiting." />
        ) : (
          <>
            {today.length ? head("Today", unread ? <Button variant="ghost" size="sm" onClick={() => readAll.mutate()}>Mark all as read</Button> : null) : null}
            {today.map(row)}
            {earlier.length ? head("Earlier", !today.length && unread ? <Button variant="ghost" size="sm" onClick={() => readAll.mutate()}>Mark all as read</Button> : null) : null}
            {earlier.map(row)}
          </>
        )}
      </main>
      <Nav />
    </Frame>
  );
}

function ReminderCard() {
  const me = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const saved = me.data?.preferences?.reminders;
  const [enabled, setEnabled] = useState(false);
  const [time, setTime] = useState("19:00");
  const [days, setDays] = useState<Day[]>(["mon", "tue", "wed", "thu", "fri"]);

  useEffect(() => {
    if (!saved) return;
    setEnabled(!!saved.enabled);
    if (saved.time) setTime(saved.time.slice(0, 5));
    if (saved.days?.length) setDays(saved.days as Day[]);
  }, [saved]);

  async function save(next: { enabled?: boolean; time?: string; days?: Day[] }, message?: string) {
    const reminders = { enabled, time, days, ...next };
    try {
      const p = await mutations.updateMe({ preferences: { ...(me.data?.preferences ?? {}), reminders } });
      qc.setQueryData(qk.me, p);
      if (message) toast(message);
    } catch (e) {
      toast({ tone: "error", message: errorMessage(e) });
    }
  }

  async function toggle(on: boolean) {
    setEnabled(on);
    save({ enabled: on }, on ? "Reminder on" : "Reminder off");
  }

  return (
    <Card surface="outlined" className="sp-enter">
      <div className="app-row" style={{ gap: 12 }}>
        <Illustration name="bell" size={56} animated />
        <div style={{ flex: 1 }}>
          <Switch label="Study reminder" description={me.data?.email ? `An email to ${me.data.email} on the days you pick. Skipped once you've studied that day.` : "A nudge here on the days you pick. Skipped once you've studied that day."} checked={enabled} disabled={!me.data} onChange={toggle} />
        </div>
      </div>
      {enabled ? (
        <div className="app-stack" style={{ marginTop: 8 }}>
          <Input
            label="Time"
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            onBlur={() => save({ time }, "Reminder time saved")}
          />
          <div role="group" aria-label="Days" style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 6 }}>
            {DAYS.map((d, i) => (
              <Chip
                key={d}
                selected={days.includes(d)}
                aria-label={DAY_NAMES[i]}
                style={{ justifyContent: "center", padding: 0 }}
                onClick={() => {
                  const next = days.includes(d) ? days.filter((x) => x !== d) : [...days, d];
                  setDays(next);
                  save({ days: next });
                }}
              >
                {DAY_NAMES[i][0]}
              </Chip>
            ))}
          </div>
        </div>
      ) : null}
    </Card>
  );
}
