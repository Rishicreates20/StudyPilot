"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Badge, Button, Card, Icon, IconButton } from "@/components/ds";
import { useToast } from "@/components/providers/toast";
import { errorMessage } from "@/lib/api/errors";
import { qk, useToday } from "@/lib/api/queries";
import type { TodayLesson, TodayPlan } from "@/lib/api/types";
import { minutesLabel, plural } from "@/lib/format";
import { mutations } from "@/lib/mutations";

/**
 * Today's lessons, under the Up next card. "+" adds the next 1, 2 or 3 lessons of the roadmap at once. Every pick is
 * saved, and the API starts each new day with as many lessons as the learner usually takes on.
 */
export function TodayLessons() {
  const today = useToday();
  const qc = useQueryClient();
  const toast = useToast();
  const [picking, setPicking] = useState(false);

  const apply = (plan: TodayPlan) => {
    qc.setQueryData(qk.today, plan);
    qc.invalidateQueries({ queryKey: qk.overview });
  };
  const add = useMutation({
    mutationFn: (count: number) => mutations.addTodayLessons(count),
    onSuccess: (plan, count) => {
      apply(plan);
      setPicking(false);
      toast({ message: `${plural(count, "lesson")} added to today` });
    },
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });
  const remove = useMutation({
    mutationFn: (topicId: string) => mutations.removeTodayLesson(topicId),
    onSuccess: apply,
    onError: (e) => toast({ tone: "error", message: errorMessage(e) }),
  });

  const plan = today.data;
  // Hidden until there's a plan (no roadmap yet, or an older API without this endpoint).
  if (!plan || (!plan.items.length && !plan.can_add)) return null;
  const allDone = plan.items.length > 0 && plan.completed === plan.items.length;
  const choices = [1, 2, 3].filter((n) => n <= plan.can_add);

  return (
    <Card surface="outlined">
      <div className="app-row app-row--between" style={{ marginBottom: 12, alignItems: "flex-start" }}>
        <div>
          <h2 className="sp-display app-h2" style={{ margin: 0 }}>Today&apos;s lessons</h2>
          <span className="app-caption app-muted">
            {plan.items.length ? `${plan.completed} of ${plan.items.length} done · ${minutesLabel(plan.total_minutes)}` : "Nothing planned yet"}
          </span>
        </div>
        {plan.can_add ? (
          <IconButton
            icon={picking ? "x" : "plus"}
            variant="secondary"
            label={picking ? "Close" : "Add lessons to today"}
            aria-expanded={picking}
            onClick={() => setPicking(!picking)}
          />
        ) : null}
      </div>

      {picking ? (
        <div className="app-stack app-stack--sm" style={{ marginBottom: 12 }}>
          <span className="app-caption">Add the next lessons from your roadmap</span>
          <div className="app-row" style={{ gap: 8, flexWrap: "wrap" }}>
            {choices.map((n) => (
              <Button key={n} size="sm" variant="secondary" icon="plus" loading={add.isPending && add.variables === n} disabled={add.isPending} onClick={() => add.mutate(n)}>
                {plural(n, "lesson")}
              </Button>
            ))}
          </div>
          <span className="app-caption app-muted">
            {plan.pace_days_observed
              ? `You usually take on ${plural(plan.lessons_per_day, "lesson")} a day. We plan each new day around that.`
              : "We'll learn how many lessons you like a day and plan new days around it."}
          </span>
        </div>
      ) : null}

      <div className="app-stack app-stack--sm">
        {plan.items.map((item, i) => (
          <LessonLine key={item.topic_id} item={item} next={i === plan.items.findIndex((x) => x.status !== "completed")}
            removing={remove.isPending && remove.variables === item.topic_id} onRemove={() => remove.mutate(item.topic_id)} />
        ))}
      </div>

      {allDone && plan.can_add ? (
        <div className="app-row" style={{ gap: 10, marginTop: 12, alignItems: "center" }}>
          <Icon name="party-popper" size={18} />
          <span className="app-caption" style={{ flex: 1 }}>All done for today. Want to keep going?</span>
          <Button size="sm" icon="plus" loading={add.isPending} onClick={() => add.mutate(1)}>Next lesson</Button>
        </div>
      ) : null}
    </Card>
  );
}

function LessonLine({ item, next, removing, onRemove }: { item: TodayLesson; next: boolean; removing: boolean; onRemove: () => void }) {
  const router = useRouter();
  const done = item.status === "completed";
  return (
    <div className="app-row" style={{ gap: 12, alignItems: "center", opacity: done ? 0.7 : 1 }}>
      <Icon name={done ? "circle-check" : "book-open"} size={20} className={done ? "app-ok" : undefined} label={done ? "Done" : undefined} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <strong style={{ display: "block", textDecoration: done ? "line-through" : undefined }}>{item.topic_title}</strong>
        <span className="app-caption app-muted">{`${item.module_title} · ${minutesLabel(item.estimated_minutes)}`}</span>
      </div>
      {done ? (
        <Badge tone="mastered" icon="check">Done</Badge>
      ) : (
        <>
          <Button size="sm" variant={next ? "sun" : "secondary"} onClick={() => router.push(`/learn/${item.topic_id}`)}>
            {item.status === "active" ? "Continue" : "Start"}
          </Button>
          <IconButton icon="x" size="sm" label={`Remove ${item.topic_title} from today`} disabled={removing} onClick={onRemove} />
        </>
      )}
    </div>
  );
}
