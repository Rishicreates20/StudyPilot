import type { ButtonProps, EmptyStateProps, IconName, IllustrationName } from "../types";
import { cx } from "../utils";
import { Button } from "./Button";
import { Illustration } from "./Illustration";
import { Starburst } from "./Starburst";

type EmptyKind = NonNullable<EmptyStateProps["kind"]>;
interface EmptyCopy {
  illustration: IllustrationName;
  title: string;
  description: string;
  actionLabel: string;
  actionIcon?: IconName;
  actionIconEnd?: IconName;
  actionVariant?: ButtonProps["variant"];
}

/** The four study-material empty states, with their paired art and copy. */
export const EMPTY: Record<EmptyKind, EmptyCopy> = {
  notes: { illustration: "notebook", title: "No notes yet", description: "Save your class notes here — upload a file or paste the text.", actionLabel: "Add notes", actionIcon: "plus" },
  quizzes: { illustration: "quiz", title: "No quizzes yet", description: "Finish a lesson to unlock its quiz: three questions, about two minutes.", actionLabel: "Continue lesson", actionIconEnd: "chevron-right", actionVariant: "sun" },
  sources: { illustration: "video", title: "No videos or links yet", description: "Save a video lesson or an article you want to study from, so it's here when you need it.", actionLabel: "Add a link", actionIcon: "link" },
  assignments: { illustration: "assignment", title: "No assignments yet", description: "Add homework or a worksheet with its due date, so you can see what's coming up.", actionLabel: "Upload assignment", actionIcon: "upload" },
};

export function EmptyState({ kind, title, description, illustration, icon, tone, action, actionLabel, onAction, animated, size, className }: EmptyStateProps) {
  const k: Partial<EmptyCopy> = (kind && EMPTY[kind]) || {};
  const art = illustration || k.illustration;
  let act = action;
  if (act === undefined && (onAction || actionLabel || k.actionLabel) && kind) {
    act = (
      <Button variant={k.actionVariant || "primary"} icon={k.actionIcon} iconEnd={k.actionIconEnd} onClick={onAction}>
        {actionLabel || k.actionLabel}
      </Button>
    );
  }
  const desc = description || k.description;
  return (
    <div className={cx("sp-empty", className)}>
      {art ? (
        <Illustration name={art} size={size || 104} animated={animated !== false} float={animated !== false} />
      ) : (
        <Starburst tone={tone || "sun"} icon={icon || "book-open"} size={88} />
      )}
      <h3 className="sp-empty__title">{title || k.title}</h3>
      {desc ? <p className="sp-empty__desc">{desc}</p> : null}
      {act || null}
    </div>
  );
}
EmptyState.kinds = EMPTY;
