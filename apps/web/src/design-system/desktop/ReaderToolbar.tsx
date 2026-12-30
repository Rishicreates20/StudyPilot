import { Fragment } from "react";
import type { ReaderFontSize, ReaderToolbarProps } from "../types";
import { cx } from "../utils";
import { Button } from "../core/Button";
import { Icon } from "../core/Icon";
import { IconButton } from "../core/IconButton";
import { SegmentedControl } from "../core/SegmentedControl";
import { FocusPill } from "../app/FocusPill";

const SIZES: ReaderFontSize[] = ["sm", "md", "lg"];
const SIZE_LABEL = { sm: "Smaller text", md: "Normal text", lg: "Larger text" } as const;
const SIZE_PX = { sm: 12, md: 14, lg: 17 } as const;

/**
 * Desktop app. Sticky bar above a lesson: breadcrumb on the left; bookmark, Focus mode, timer, depth and text size.
 * One row when the bar is wide; otherwise the reading controls (timer, depth, text size) drop to a second row, so
 * nothing has to be hidden when the tutor chat takes part of the width. The markup order is the order on screen at
 * every width, so Tab follows what the eye sees.
 */
export function ReaderToolbar({
  onBack, backLabel, crumbs, onToggleSidebar, depth, depthOptions = ["Simpler", "Standard", "Deep dive"], onDepthChange, time, paused, onTogglePause,
  fontSize = "md", onFontSize, bookmarked, onBookmark, focus, onFocus, className,
}: ReaderToolbarProps) {
  return (
    <div className={cx("sp-rtool", className)}>
      <div className="sp-rtool__bar">
        <div className="sp-rtool__left">
          {onBack ? <IconButton icon="chevron-left" label={backLabel || "Back"} onClick={onBack} /> : null}
          {onToggleSidebar ? <IconButton icon="panel-left" label={focus ? "Show sidebar" : "Hide sidebar"} onClick={onToggleSidebar} /> : null}
          {crumbs ? (
            <nav className="sp-crumbs" aria-label="Breadcrumb">
              {crumbs.map((c, i) => {
                const crumb = typeof c === "string" ? { label: c } : c;
                const last = i === crumbs.length - 1;
                return (
                  <Fragment key={i}>
                    {i ? <Icon name="chevron-right" size={14} /> : null}
                    {last || !crumb.href ? (
                      <span aria-current={last ? "page" : undefined} title={crumb.label}>{crumb.label}</span>
                    ) : (
                      <a href={crumb.href} className="sp-focus" title={crumb.label} onClick={crumb.onClick}>{crumb.label}</a>
                    )}
                  </Fragment>
                );
              })}
            </nav>
          ) : null}
        </div>
        <div className="sp-rtool__actions">
          {onBookmark ? (
            <IconButton icon="bookmark" label={bookmarked ? "Remove bookmark" : "Bookmark this lesson"} aria-pressed={!!bookmarked} variant={bookmarked ? "primary" : "ghost"} onClick={onBookmark} />
          ) : null}
          {onFocus ? (
            <Button variant={focus ? "primary" : "secondary"} size="sm" icon={focus ? "minimize-2" : "maximize-2"} aria-pressed={!!focus} title={focus ? "Exit focus" : "Focus mode"} onClick={onFocus}>
              <span className="sp-rtool__label">{focus ? "Exit focus" : "Focus mode"}</span>
            </Button>
          ) : null}
        </div>
        <div className="sp-rtool__reading">
          {time ? <FocusPill time={time} paused={paused} /> : null}
          {onTogglePause ? <IconButton icon={paused ? "play" : "pause"} label={paused ? "Resume timer" : "Pause timer"} size="sm" onClick={onTogglePause} /> : null}
          {depth ? <SegmentedControl label="Lesson depth" options={depthOptions} value={depth} onChange={onDepthChange} /> : null}
          {onFontSize ? (
            <div className="sp-seg" role="group" aria-label="Text size">
              {SIZES.map((z) => (
                <button key={z} type="button" aria-pressed={fontSize === z} onClick={() => onFontSize(z)} aria-label={SIZE_LABEL[z]} style={{ fontSize: SIZE_PX[z] }}>A</button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
