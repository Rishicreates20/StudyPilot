"use client";
import { useState } from "react";
import type { PasswordInputProps } from "../types";
import { cx, useFieldId } from "../utils";
import { Icon } from "./Icon";

const STRENGTH = ["Too short", "Weak", "Okay", "Strong"];

/** Password field with show/hide and an optional 0–3 strength meter. */
export function PasswordInput({ label, hint, error, className, id: givenId, strength, autoComplete, ...rest }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const id = useFieldId(givenId);
  const desc = error ? id + "-err" : hint ? id + "-hint" : undefined;
  return (
    <div className={cx("sp-field", className)} suppressHydrationWarning>
      {label ? <label className="sp-field__label" htmlFor={id}>{label}</label> : null}
      <div className="sp-input" data-invalid={error ? "true" : undefined} suppressHydrationWarning>
        <Icon name="lock" size={18} />
        <input
          {...rest}
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete || "current-password"}
          aria-describedby={desc}
          aria-invalid={error ? true : undefined}
          suppressHydrationWarning
        />
        <button type="button" className="sp-input__reveal sp-focus" aria-label={visible ? "Hide password" : "Show password"} aria-pressed={visible} onClick={() => setVisible(!visible)}>
          <Icon name={visible ? "eye-off" : "eye"} size={18} />
        </button>
      </div>
      {strength != null ? (
        <div className="sp-strength" data-level={strength}>
          <span /><span /><span />
          <em>{STRENGTH[strength] || ""}</em>
        </div>
      ) : null}
      {error ? (
        <span className="sp-field__error" id={id + "-err"}><Icon name="circle-alert" size={14} />{error}</span>
      ) : hint ? (
        <span className="sp-field__hint" id={id + "-hint"}>{hint}</span>
      ) : null}
    </div>
  );
}
