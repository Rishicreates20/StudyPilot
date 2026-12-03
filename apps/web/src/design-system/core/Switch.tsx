"use client";
import { useState } from "react";
import type { SwitchProps } from "../types";
import { cx, useFieldId } from "../utils";
import { Icon } from "./Icon";

export function Switch({ label, description, checked, defaultChecked, onChange, disabled, id: givenId, className }: SwitchProps) {
  const id = useFieldId(givenId);
  const [own, setOwn] = useState(!!defaultChecked);
  const on = checked !== undefined ? checked : own;
  return (
    <div className={cx("sp-switchrow", className)}>
      <span className="sp-switchrow__text">
        <label htmlFor={id} className="sp-switchrow__label">{label}</label>
        {description ? <span className="sp-switchrow__desc" id={id + "-d"}>{description}</span> : null}
      </span>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={on}
        aria-describedby={description ? id + "-d" : undefined}
        disabled={disabled}
        className="sp-switch"
        onClick={() => { setOwn(!on); onChange?.(!on); }}
      >
        <span className="sp-switch__thumb">{on ? <Icon name="check" size={12} strokeWidth={3} /> : null}</span>
      </button>
    </div>
  );
}
