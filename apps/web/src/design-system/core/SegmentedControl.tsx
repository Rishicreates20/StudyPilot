"use client";
import { useState } from "react";
import type { SegmentedControlProps } from "../types";
import { cx } from "../utils";

export function SegmentedControl({ options = [], value, defaultValue, onChange, label, fullWidth, className }: SegmentedControlProps) {
  const norm = options.map((o) => (typeof o === "string" ? { value: o, label: o } : o));
  const [own, setOwn] = useState(defaultValue || norm[0]?.value);
  const current = value !== undefined ? value : own;
  return (
    <div className={cx("sp-seg", fullWidth && "sp-seg--full", className)} role="group" aria-label={label}>
      {norm.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === current} onClick={() => { setOwn(o.value); onChange?.(o.value); }}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
