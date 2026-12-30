"use client";
import { useState } from "react";
import type { BadgeProps, IconName, SourceCardProps } from "../types";
import { cx } from "../utils";
import { Icon } from "./Icon";
import { Skeleton } from "./Skeleton";

/** Kind label and line icon. The kind is already written on the row, so the icon stays in the muted text colour. */
const SOURCE: Record<SourceCardProps["type"], [string, IconName]> = {
  note: ["Notes", "file-text"],
  quiz: ["Quiz", "list-checks"],
  video: ["Video", "play"],
  link: ["Link", "link"],
  assignment: ["Assignment", "pencil"],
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

/** One piece of study material: a quiet icon tile, the kind, the title and its status. `placeholder` renders a loading row of that type. */
export function SourceCard({ type, title, meta, detail, status, statusLabel, duration, kindLabel, action, href, onClick, thumbnail, placeholder, className }: SourceCardProps) {
  const t = SOURCE[type] || SOURCE.note;
  const [broken, setBroken] = useState<string | null>(null);
  const image = thumbnail && thumbnail !== broken ? thumbnail : null;
  if (placeholder) {
    return (
      <div className={cx("sp-source", className)} aria-busy>
        <span className="sp-source__thumb"><Icon name={t[1]} size={22} /></span>
        <div className="sp-source__main" style={{ display: "grid", gap: 8 }}>
          <Skeleton width="40%" height={10} />
          <Skeleton width="75%" height={14} />
          <Skeleton width="55%" height={10} />
        </div>
      </div>
    );
  }
  // Ready is the normal state, so it says nothing; "Link only" and "Partly read" still do, without a tick.
  const st = !status || (status === "ready" && !statusLabel) ? null : status === "ready" ? (["neutral", null, ""] as const) : STATUS[status];
  const stLabel = statusLabel || (st ? st[2] : null);
  const cls = cx("sp-source", (href || onClick) && "sp-source--action", className);
  const body = (
    <>
      <span className={cx("sp-source__thumb", image && "sp-source__thumb--image")} aria-hidden>
        {image ? <img src={image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(image)} /> : <Icon name={t[1]} size={22} />}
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
