"use client";
import type { RatingDockProps } from "../types";
import { cx } from "../utils";
import { nextIntervals, type Rating } from "../plan";

const RATINGS: [Rating, string][] = [["again", "Again"], ["hard", "Hard"], ["good", "Good"], ["easy", "Easy"]];

/** Each rating carries its word and its interval. */
export function RatingDock({ interval, labels, onRate, className }: RatingDockProps) {
  const iv = { ...nextIntervals(interval), ...labels };
  return (
    <div className={cx("sp-dock", className)} role="group" aria-label="Rate your recall">
      {RATINGS.map(([r, label]) => (
        <button key={r} type="button" className={"sp-rate sp-rate--" + r} onClick={() => onRate?.(r)}>
          {label}
          <small>{iv[r]}</small>
        </button>
      ))}
    </div>
  );
}
RatingDock.intervals = nextIntervals;
