"use client";
import { useState } from "react";
import type { MinutesPickerProps } from "../types";
import { cx, useFieldId, type CSSVars } from "../utils";
import { Chip } from "./Chip";
import { Icon } from "./Icon";
import { planDays } from "../plan";

export function MinutesPicker({ value, defaultValue, onChange, options = [15, 30, 45, 60], min = 10, max = 120, showPlan, className }: MinutesPickerProps) {
  const [own, setOwn] = useState(defaultValue || 30);
  const v = value !== undefined ? value : own;
  const id = useFieldId();
  const set = (n: number) => { setOwn(n); onChange?.(n); };
  const days = planDays(v);
  const hours = Math.round((days * v) / 60);
  const rangeStyle: CSSVars = { "--p": ((v - min) / (max - min)) * 100 + "%" };
  return (
    <div className={cx("sp-minutes", className)}>
      <p className="sp-minutes__value" aria-live="polite">{v}<span> min a day</span></p>
      <div className="sp-minutes__chips" role="group" aria-label="Quick picks">
        {options.map((o) => <Chip key={o} selected={o === v} onClick={() => set(o)}>{o} min</Chip>)}
      </div>
      <label className="sp-sr" htmlFor={id}>Minutes a day</label>
      <input id={id} type="range" min={min} max={max} step={5} value={v} className="sp-range" onChange={(e) => set(+e.target.value)} style={rangeStyle} />
      <div className="sp-minutes__scale" aria-hidden><span>{min}m</span><span>{max}m</span></div>
      {showPlan === false ? null : (
        <div className="sp-minutes__plan">
          <Icon name="calendar-days" size={18} />
          <span>Your plan: <strong>{days} days</strong>, about {hours} hours in total</span>
        </div>
      )}
    </div>
  );
}
MinutesPicker.planDays = planDays;
