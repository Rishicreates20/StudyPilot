"use client";
import { useEffect, useId } from "react";
import type { SheetProps } from "../types";
import { cx } from "../utils";
import { IconButton } from "../core/IconButton";

/** App only. Bottom sheet over a scrim; Escape closes. `inline` renders it in place (previews). */
export function Sheet({ open, title, onClose, footer, inline, children, className }: SheetProps) {
  useEffect(() => {
    if (!open || !onClose) return;
    const f = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", f);
    return () => document.removeEventListener("keydown", f);
  }, [open, onClose]);
  const id = "sp-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  if (open === false) return null;
  const sheet = (
    <div className={cx("sp-sheet", className)} role="dialog" aria-modal={inline ? undefined : true} aria-labelledby={id + "-t"}>
      <span className="sp-sheet__grab" aria-hidden />
      <div className="sp-sheet__head">
        <h2 className="sp-sheet__title" id={id + "-t"}>{title}</h2>
        {onClose ? <IconButton icon="x" label="Close" onClick={onClose} /> : null}
      </div>
      {/* Focusable so arrow keys scroll it: Close sits outside, and some sheets hold only text. */}
      <div className="sp-sheet__body" tabIndex={0}>{children}</div>
      {footer ? <div className="sp-sheet__foot">{footer}</div> : null}
    </div>
  );
  if (inline) return sheet;
  return (
    <div style={{ position: "fixed", inset: 0, display: "flex", flexDirection: "column", justifyContent: "flex-end", zIndex: 50 }}>
      <div className="sp-scrim" onClick={onClose} />
      {sheet}
    </div>
  );
}
