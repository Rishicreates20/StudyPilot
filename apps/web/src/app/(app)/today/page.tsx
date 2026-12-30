"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Badge, Button, Card, CountUp, EmptyState, Icon, IconButton, Illustration, Panel, StatCard, TopBar, TopicRow,
} from "@/components/ds";
import type { IllustrationName } from "@/components/ds";
import { useAuth } from "@/components/providers/auth";
import { useToast } from "@/components/providers/toast";
import { Frame, Nav } from "@/components/shell/frame";
import { PreviewBanner } from "@/components/shell/preview-banner";
import { ErrorNotice, ScreenSkeleton } from "@/components/shell/states";
import { errorMessage } from "@/lib/api/errors";
import { useGoals, useMe, useOverview, useRecommendations, useToday, useUnreadCount } from "@/lib/api/queries";
import type { Recommendation } from "@/lib/api/types";
import { greeting, minutesLabel, plural } from "@/lib/format";
import { mutations } from "@/lib/mutations";
import { TodayLessons } from "@/features/today/today-lessons";
import { Tour } from "@/features/tour/tour";
import { evaluateStreak } from "@/features/today/streak";
import { ProfileUpdateReminder } from "@/features/learning-context/profile-update-reminder";
import { PracticeSuggestionCard } from "@/features/practice/suggestion-card";

const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"];
const enter = (i: number) => ({ className: "sp-enter", style: { ["--i" as string]: i } });

function StreakFireIcon() {
  return (
    <span className="app-streak-fire" role="img" aria-label="New streak record fire">
      <span className="app-streak-fire__ember app-streak-fire__ember--1" aria-hidden="true" />
      <span className="app-streak-fire__ember app-streak-fire__ember--2" aria-hidden="true" />
      <svg className="app-streak-fire__svg" viewBox="0 0 24 24" aria-hidden="true">
        <path
          className="app-streak-fire__outer"
          d="M12 2C10.5 6 7 8.5 7 13a5 5 0 0 0 10 0c0-2.5-1.2-4.6-2.5-6-.4 1.3-1.2 2-2.2 2 .5-2.2.7-4.5-.3-7Z"
        />
        <path
          className="app-streak-fire__core"
          d="M12 10.5c-1 1.5-2.2 2.6-2.2 4.3a2.2 2.2 0 1 0 4.4 0c0-1.4-.9-2.7-2.2-4.3Z"
        />
      </svg>
    </span>
  );
}

export default function TodayPage() {
  const router = useRouter();
  const me = useMe();
  const overview = useOverview();
  const goals = useGoals();
  const recs = useRecommendations();
  const unread = useUnreadCount();

  // First run: no goals and onboarding never finished, so go straight to the wizard.
  useEffect(() => {
    if (me.data && goals.data && goals.data.length === 0 && !me.data.onboarding_completed_at) router.replace("/onboarding");
  }, [me.data, goals.data, router]);

  const o = overview.data;
  const { session } = useAuth();
  const fullName: string | undefined = me.data?.display_name || session?.user?.user_metadata?.full_name;
  const name = fullName?.split(" ")[0];
  const avatar = (me.data?.avatar as IllustrationName | null) ?? "student";

  return (
    <Frame>
      <TopBar
        leading={
          <Link href="/profile" aria-label="Your profile">
            <Illustration name={avatar} size={40} />
          </Link>
        }
        title="Today"
        actions={
          <div className="app-row" style={{ gap: 8 }}>
            {o ? <Badge tone="neutral" icon="clock">{`${o.study_minutes_today}m today`}</Badge> : null}
            <IconButton icon="bell" label={unread.data ? `Notifications, ${unread.data} unread` : "Notifications"} onClick={() => router.push("/notifications")} />
          </div>
        }
      />
      <main className="app-main">
        <p className="app-p app-muted">{name ? `Hi, ${name}` : greeting()}</p>
        <PreviewBanner />
        <ProfileUpdateReminder currentActivityTitle={o?.up_next?.goal_title ?? goals.data?.[0]?.title ?? null} />
        {overview.isPending || goals.isPending ? (
          <ScreenSkeleton rows={3} />
        ) : overview.error ? (
          <ErrorNotice error={overview.error} title="Couldn't load today" onRetry={() => overview.refetch()} />
        ) : !goals.data?.length ? (
          <EmptyState
            illustration="target"
            title="Set your first goal"
            description="Tell us what you're learning and how long you have each day, and we'll build a day-by-day roadmap."
            actionLabel="Set a goal"
            onAction={() => router.push("/onboarding")}
          />
        ) : (
          <>
            <TodayTour />
            {o?.up_next ? (
              <div {...enter(0)} data-tour="up-next">
                <Panel
                  eyebrow={`Up next · ${o.up_next.module_title} · Day ${o.up_next.day_number} of ${o.up_next.plan_days}`}
                  title={<span style={{ display: "block", maxWidth: "62%" }}>{o.up_next.topic_title}</span>}
                  style={{ position: "relative", overflow: "visible" }}
                >
                  <div style={{ position: "absolute", top: -14, right: 8 }}>
                    <Illustration name="plane" size={120} animated float />
                  </div>
                  <Card padding="sm">
                    <div className="app-row" style={{ gap: 16 }}>
                      <Illustration name="book" size={48} />
                      <div style={{ flex: 1 }}>
                        <strong>{o.up_next.goal_title}</strong>
                        <p className="app-p app-muted" style={{ marginTop: 2 }}>About {minutesLabel(o.up_next.estimated_minutes)}</p>
                      </div>
                    </div>
                  </Card>
                  <Button size="lg" fullWidth iconEnd="chevron-right" variant="sun" onClick={() => router.push(`/learn/${o.up_next!.topic_id}`)}>
                    Continue lesson
                  </Button>
                </Panel>
              </div>
            ) : (
              <div {...enter(0)}>
                <Panel eyebrow="Up next" title="Your roadmap is waiting">
                  <p className="app-p">Review and start a roadmap to see today&apos;s lesson here.</p>
                  <Button size="lg" fullWidth iconEnd="chevron-right" onClick={() => router.push("/roadmap")}>
                    Open roadmap
                  </Button>
                </Panel>
              </div>
            )}

            {o?.up_next ? (
              <div {...enter(1)} data-tour="today-lessons">
                <TodayLessons />
              </div>
            ) : null}

            {o && o.has_data && me.data?.preferences?.show_streak !== false ? (() => {
              const streakInfo = evaluateStreak(o.streak_days, o.best_streak_days ?? 0, !!o.studied_today);
              return (
                <div {...enter(1)}>
                  <Card surface="outlined" className={streakInfo.isNewRecord ? "app-streak-record-card" : undefined}>
                    <div className="app-row app-row--between" style={{ marginBottom: 14, flexWrap: "wrap", rowGap: 6 }}>
                      <div className="app-row" style={{ gap: 8 }}>
                        {streakInfo.isNewRecord ? <StreakFireIcon /> : null}
                        <h2 className="sp-display app-h2" style={{ margin: 0, whiteSpace: "nowrap" }}>
                          <CountUp value={o.streak_days} />-day streak
                        </h2>
                        {streakInfo.isNewRecord ? (
                          <Badge tone="developing" icon="flame">New record</Badge>
                        ) : null}
                      </div>
                      <span className="app-caption app-muted" style={{ whiteSpace: "nowrap" }}>{minutesLabel(o.study_minutes_7d)} this week</span>
                    </div>
                    <StreakNote streak={o.streak_days} best={o.best_streak_days ?? 0} studiedToday={!!o.studied_today} />
                    <div className="sp-week">
                      {o.week.map((d, i) => {
                        const today = i === o.week.length - 1;
                        return (
                          <div key={d.date} className="sp-week__day">
                            <span className="sp-week__dot" data-done={d.active ? "true" : undefined} data-today={today ? "true" : undefined} style={{ ["--i" as string]: i }}>
                              {d.active ? <Icon name="check" size={16} strokeWidth={2.5} label="Studied" /> : null}
                            </span>
                            {DAY_LETTERS[new Date(d.date + "T00:00:00").getDay()]}
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                </div>
              );
            })() : null}

            {o && o.has_data ? (
              <div {...enter(2)} >
                <div className="app-grid-2">
                  <StatCard illustration="clock" animated size={56} value={<CountUp value={o.lessons_completed} />} label={`of ${plural(o.topics_total, "topic")} done`} />
                  <StatCard
                    illustration="target"
                    size={56}
                    value={o.average_quiz_score != null ? <CountUp value={Math.round(o.average_quiz_score)} suffix="%" /> : "—"}
                    label={o.quizzes_taken ? `Average of ${plural(o.quizzes_taken, "quiz", "quizzes")}` : "No quizzes yet"}
                  />
                </div>
              </div>
            ) : (
              <div {...enter(2)}>
                <Card surface="outlined" padding="sm">
                  <div className="app-row" style={{ gap: 14 }}>
                    <Illustration name="clock" size={48} />
                    <p className="app-p">Finish your first lesson to start your streak. Your progress shows up here.</p>
                  </div>
                </Card>
              </div>
            )}

            {o && o.cards_due > 0 ? (
              <div {...enter(3)}>
                <TopicRow
                  title={plural(o.cards_due, "card") + " due"}
                  meta={`About ${Math.max(1, Math.round(o.cards_due / 4))} min of recall`}
                  illustration="cards"
                  action={<Button variant="sun" size="sm" onClick={() => router.push("/review")}>Review</Button>}
                />
              </div>
            ) : null}

            {recs.data?.slice(0, 2).map((r, i) => <RecommendationRow key={r.id} rec={r} index={4 + i} />)}

            <div {...enter(6)}>
              <PracticeSuggestionCard />
            </div>
          </>
        )}
      </main>
      <Nav />
    </Frame>
  );
}

/** Waits for Today's lessons too, so the tour can point at them. */
function TodayTour() {
  const today = useToday();
  return <Tour name="today" ready={!today.isPending || today.failureCount > 0} />;
}

const ACTION_COPY: Record<string, { label: string; art: IllustrationName; cta: string }> = {
  revise_topic: { label: "Review the weak concept", art: "bulb", cta: "Revise" },
  take_quiz: { label: "Check your understanding", art: "quiz", cta: "Take the quiz" },
  review_flashcards: { label: "Your cards are ready", art: "cards", cta: "Review" },
  start_topic: { label: "Ready for the next topic", art: "plane", cta: "Start" },
  continue_topic: { label: "Pick up where you left off", art: "book", cta: "Continue" },
  goal_complete: { label: "Goal complete", art: "trophy", cta: "See roadmap" },
  generate_roadmap: { label: "Plan this goal", art: "target", cta: "Open roadmap" },
};

function recHref(rec: Recommendation): string | null {
  if (rec.action === "review_flashcards") return "/review";
  if (rec.action === "goal_complete" || rec.action === "generate_roadmap") return rec.goal_id ? `/roadmap?goal=${rec.goal_id}` : "/roadmap";
  return rec.topic_id ? `/learn/${rec.topic_id}${rec.action === "take_quiz" ? "?quiz=1" : ""}` : null;
}

function RecommendationRow({ rec, index }: { rec: Recommendation; index: number }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const copy = ACTION_COPY[rec.action] ?? { label: "Suggested next step", art: "bulb" as IllustrationName, cta: "Go" };
  const href = recHref(rec);
  const update = useMutation({
    mutationFn: (status: "accepted" | "dismissed") => mutations.updateRecommendation(rec.id, status),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["recommendations"] }),
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  return (
    <div {...enter(index)}>
      <Card surface="outlined" padding="sm">
        <div className="app-row" style={{ gap: 14, alignItems: "flex-start" }}>
          <Illustration name={copy.art} size={48} />
          <div className="app-stack app-stack--sm" style={{ flex: 1 }}>
            <strong>{copy.label}</strong>
            <p className="app-p app-muted">{rec.reason}</p>
            <div className="app-row" style={{ gap: 8 }}>
              {href ? (
                <Button
                  size="sm"
                  onClick={() => {
                    update.mutate("accepted");
                    router.push(href);
                  }}
                >
                  {copy.cta}
                </Button>
              ) : null}
              <Button size="sm" variant="ghost" loading={update.isPending} onClick={() => update.mutate("dismissed")}>
                Not now
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

/** One line under the streak heading: a nudge before today's session, then the learner's best run. */
function StreakNote({ streak, best, studiedToday }: { streak: number; best: number; studiedToday: boolean }) {
  const { noteText, showBestBadge, isNewRecord } = evaluateStreak(streak, best, studiedToday);
  return (
    <div className="app-row" style={{ gap: 8, marginBottom: 14, alignItems: "center" }}>
      <Icon name={isNewRecord ? "flame" : studiedToday ? "circle-check" : "flame"} size={18} className={studiedToday ? "app-ok" : undefined} />
      <span className="app-caption" style={{ flex: 1 }}>{noteText}</span>
      {showBestBadge ? <Badge tone="neutral" icon="trophy">{`Best ${plural(best, "day")}`}</Badge> : null}
    </div>
  );
}
