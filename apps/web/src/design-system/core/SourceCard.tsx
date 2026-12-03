import type { BadgeProps, IconName, IllustrationName, SourceCardProps } from "../types";
import { cx } from "../utils";
import { Icon } from "./Icon";
import { Illustration } from "./Illustration";
import { Skeleton } from "./Skeleton";

const SOURCE: Record<SourceCardProps["type"], [string, IllustrationName, string]> = {
  note: ["Notes", "notebook", "note"],
  quiz: ["Quiz", "quiz", "quiz"],
  video: ["Video", "video", "video"],
  link: ["Link", "link", "link"],
  assignment: ["Assignment", "assignment", "assignment"],
};
const STATUS: Record<NonNullable<SourceCardProps["status"]>, [NonNullable<BadgeProps["tone"]>, IconName | null, string]> = {
  ready: ["mastered", "check", "Ready"],
  processing: ["neutral", "refresh-cw", "Reading…"],
  failed: ["danger", "circle-alert", "Couldn't read"],
  due: ["developing", "calendar-days", "Due"],
  overdue: ["danger", "circle-alert", "Overdue"],
  done: ["mastered", "check", "Submitted"],
  new: ["primary", null, "New"],
};

/** One piece of study material with its paired art and tint. `placeholder` renders a loading row of that type. */
export function SourceCard({ type, title, meta, detail, status, statusLabel, duration, kindLabel, action, href, onClick, placeholder, className }: SourceCardProps) {
  const t = SOURCE[type] || SOURCE.note;
  if (placeholder) {
    return (
      <div className={cx("sp-source", className)} aria-busy>
        <span className={"sp-source__thumb sp-source__thumb--" + t[2]}><Illustration name={t[1]} size={44} background={false} /></span>
        <div className="sp-source__main" style={{ display: "grid", gap: 8 }}>
          <Skeleton width="40%" height={10} />
          <Skeleton width="75%" height={14} />
          <Skeleton width="55%" height={10} />
        </div>
      </div>
    );
  }
  const st = status ? STATUS[status] : null;
  const stLabel = statusLabel || (st ? st[2] : null);
  const cls = cx("sp-source", (href || onClick) && "sp-source--action", className);
  const body = (
    <>
      <span className={"sp-source__thumb sp-source__thumb--" + t[2]} aria-hidden>
        <Illustration name={t[1]} size={44} background={false} />
        {type === "video" && duration ? <span className="sp-source__dur">{duration}</span> : null}
      </span>
      <span className="sp-source__main">
        <span className="sp-source__kind">{kindLabel || t[0]}{meta ? <> · {meta}</> : ""}</span>
        <span className="sp-source__title">{title}</span>
        {detail ? <span className="sp-source__detail">{detail}</span> : null}
      </span>
      {st || action ? (
        <span className="sp-source__side">
          {st ? (
            <span className={"sp-badge sp-badge--" + st[0]}>
              {st[1] ? <Icon name={st[1]} size={14} className={status === "processing" ? "sp-spin" : undefined} /> : null}
              {stLabel}
            </span>
          ) : null}
          {action || null}
        </span>
      ) : null}
    </>
  );
  if (href) return <a className={cls} href={href} onClick={onClick}>{body}</a>;
  if (onClick) return <button type="button" className={cls} onClick={onClick}>{body}</button>;
  return <div className={cls}>{body}</div>;
}
