"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Badge, Button, Card, EmptyState, Icon, IconButton, Illustration, Panel, TopBar, TopicRow,
} from "@/components/ds";
import type { IllustrationName } from "@/components/ds";
import { useToast } from "@/components/providers/toast";
import { useDesktopShell } from "@/components/shell/desktop";
import { Frame, Nav } from "@/components/shell/frame";
import { PreviewBanner } from "@/components/shell/preview-banner";
import { ErrorNotice, ScreenSkeleton } from "@/components/shell/states";
import { errorMessage } from "@/lib/api/errors";
import { useCurrentRoadmap, useGoals, useMe, useOverview, useRecommendations, useToday, useUnreadCount } from "@/lib/api/queries";
import type { Overview, Recommendation } from "@/lib/api/types";
import { minutesLabel, plural } from "@/lib/format";
import { mutations } from "@/lib/mutations";
import { PlanPath } from "@/features/plan/plan-path";
import { TodayLessons } from "@/features/today/today-lessons";
import { Tour } from "@/features/tour/tour";
import { evaluateStreak } from "@/features/today/streak";
import { ProfileUpdateReminder } from "@/features/learning-context/profile-update-reminder";
import { PracticeSuggestionCard } from "@/features/practice/suggestion-card";

const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"];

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
  const roadmap = useCurrentRoadmap(o?.up_next?.goal_id);
  // The desktop sidebar already holds the profile and notifications.
  const desktop = useDesktopShell();
  const avatar = (me.data?.avatar as IllustrationName | null) ?? "student";

  return (
    <Frame>
      <TopBar
        leading={desktop ? undefined : (
          <Link href="/profile" aria-label="Your profile">
            <Illustration name={avatar} size={40} />
          </Link>
        )}
        title="Today"
        actions={
          <div className="app-row" style={{ gap: 8 }}>
            {o ? <span className="app-caption app-muted">{`${o.study_minutes_today} of ${o.daily_goal_minutes} min today`}</span> : null}
            {desktop ? null : <IconButton icon="bell" label={unread.data ? `Notifications, ${unread.data} unread` : "Notifications"} onClick={() => router.push("/notifications")} />}
          </div>
        }
      />
      <main className="app-main">
        <PreviewBanner />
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
            <div className="app-split">
              <div className="app-split__main">
                {o?.up_next ? (
                  <Panel
                    className="app-upnext"
                    data-tour="up-next"
                    eyebrow={`Up next in ${o.up_next.goal_title}`}
                    title={o.up_next.topic_title}
                    description={`Day ${o.up_next.day_number} of ${o.up_next.plan_days}, about ${minutesLabel(o.up_next.estimated_minutes)}`}
                  >
                    {roadmap.data || roadmap.isPending ? <PlanPath modules={roadmap.data?.modules} /> : null}
                    <Button size="lg" fullWidth iconEnd="chevron-right" variant="sun" onClick={() => router.push(`/learn/${o.up_next!.topic_id}`)}>
                      Continue lesson
                    </Button>
                  </Panel>
                ) : (
                  <Panel title="Your roadmap is waiting">
                    <p className="app-p">Review and start a roadmap to see today&apos;s lesson here.</p>
                    <Button size="lg" fullWidth iconEnd="chevron-right" onClick={() => router.push("/roadmap")}>
                      Open roadmap
                    </Button>
                  </Panel>
                )}

                {o?.up_next ? (
                  <div data-tour="today-lessons">
                    <TodayLessons />
                  </div>
                ) : null}

                {o && o.cards_due > 0 ? (
                  <TopicRow
                    title={plural(o.cards_due, "card") + " due"}
                    meta={`About ${Math.max(1, Math.round(o.cards_due / 4))} min of recall`}
                    illustration="cards"
                    action={<Button variant="secondary" size="sm" onClick={() => router.push("/review")}>Review</Button>}
                  />
                ) : null}

                {recs.data?.slice(0, 2).map((r) => <RecommendationRow key={r.id} rec={r} />)}

                <PracticeSuggestionCard />
              </div>

              <div className="app-split__side">
                {o?.has_data ? <Progress o={o} showStreak={me.data?.preferences?.show_streak !== false} /> : (
                  <Card surface="outlined" padding="sm">
                    <p className="app-p app-muted">Your streak and quiz scores show here after your first lesson.</p>
                  </Card>
                )}
                <ProfileUpdateReminder currentActivityTitle={o?.up_next?.goal_title ?? goals.data?.[0]?.title ?? null} />
              </div>
            </div>
          </>
        )}
      </main>
      <Nav />
    </Frame>
  );
}

/** This week's study days, then lessons finished and the quiz average, as plain figures on one card. */
function Progress({ o, showStreak }: { o: Overview; showStreak: boolean }) {
  const streakInfo = evaluateStreak(o.streak_days, o.best_streak_days ?? 0, !!o.studied_today);
  return (
    <Card surface="outlined" className={showStreak && streakInfo.isNewRecord ? "app-streak-record-card" : undefined}>
      {showStreak ? (
        <div className="app-progress__streak">
          <div className="app-row app-row--between" style={{ marginBottom: 12, flexWrap: "wrap", rowGap: 4 }}>
            <div className="app-row" style={{ gap: 8 }}>
              {streakInfo.isNewRecord ? <StreakFireIcon /> : null}
              <h2 className="sp-display app-h2" style={{ margin: 0, whiteSpace: "nowrap" }}>{o.streak_days}-day streak</h2>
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
        </div>
      ) : null}
      <dl className="app-figures">
        <div>
          <dt>{`of ${plural(o.topics_total, "topic")} done`}</dt>
          <dd className="sp-display">{o.lessons_completed}</dd>
        </div>
        <div>
          <dt>{o.quizzes_taken ? `average of ${plural(o.quizzes_taken, "quiz", "quizzes")}` : "quizzes taken"}</dt>
          <dd className="sp-display">{o.average_quiz_score != null ? `${Math.round(o.average_quiz_score)}%` : o.quizzes_taken}</dd>
        </div>
      </dl>
    </Card>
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

function RecommendationRow({ rec }: { rec: Recommendation }) {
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
      <Card surface="outlined" padding="sm">
        <div className="app-row" style={{ gap: 14, alignItems: "flex-start" }}>
          <Illustration name={copy.art} size={48} />
          <div className="app-stack app-stack--sm" style={{ flex: 1, minWidth: 0 }}>
            <strong>{copy.label}</strong>
            <p className="app-p app-muted">{rec.reason}</p>
            <div className="app-row" style={{ gap: 8 }}>
              {href ? (
                <Button
                  size="sm"
                  variant="secondary"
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
  );
}

/** One line under the streak heading: a nudge before today's session, then the learner's best run. */
function StreakNote({ streak, best, studiedToday }: { streak: number; best: number; studiedToday: boolean }) {
  const { noteText, showBestBadge, isNewRecord } = evaluateStreak(streak, best, studiedToday);
  return (
    <div className="app-row" style={{ gap: 8, marginBottom: 14, alignItems: "center" }}>
      {isNewRecord ? null : <Icon name={studiedToday ? "circle-check" : "flame"} size={18} className={studiedToday ? "app-ok" : undefined} />}
      <span className="app-caption" style={{ flex: 1 }}>{noteText}</span>
      {showBestBadge ? <Badge tone="neutral" icon="trophy">{`Best ${plural(best, "day")}`}</Badge> : null}
    </div>
  );
}
