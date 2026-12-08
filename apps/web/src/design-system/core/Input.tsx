"use client";
import type { TextareaHTMLAttributes } from "react";
import type { InputProps } from "../types";
import { cx, useFieldId } from "../utils";
import { Icon } from "./Icon";

/** Pill text field (or a multi-line box) with label, hint and an inline error. */
export function Input({ label, hint, error, icon, className, id: givenId, multiline, rows, ...rest }: InputProps) {
  const id = useFieldId(givenId);
  const desc = error ? id + "-err" : hint ? id + "-hint" : undefined;
  const fieldProps = { ...rest, id, "aria-describedby": desc, "aria-invalid": error ? true : undefined };
  return (
    <div className={cx("sp-field", className)} suppressHydrationWarning>
      {label ? <label className="sp-field__label" htmlFor={id}>{label}</label> : null}
      <div className={cx("sp-input", multiline && "sp-input--multi")} data-invalid={error ? "true" : undefined} suppressHydrationWarning>
        {icon ? <Icon name={icon} size={18} /> : null}
        {multiline ? (
          <textarea {...(fieldProps as TextareaHTMLAttributes<HTMLTextAreaElement>)} rows={rows || 5} suppressHydrationWarning />
        ) : (
          <input {...fieldProps} suppressHydrationWarning />
        )}
      </div>
      {error ? (
        <span className="sp-field__error" id={id + "-err"}><Icon name="circle-alert" size={14} />{error}</span>
      ) : hint ? (
        <span className="sp-field__hint" id={id + "-hint"}>{hint}</span>
      ) : null}
    </div>
  );
}
