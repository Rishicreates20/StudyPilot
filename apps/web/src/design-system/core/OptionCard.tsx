import type { OptionCardProps } from "../types";
import { cx } from "../utils";
import { Icon } from "./Icon";

/** Quiz answer (≥56px). Correct/incorrect carry a named check / X, never colour alone. */
export function OptionCard({ letter, state = "idle", className, children, ...rest }: OptionCardProps) {
  const done = state === "correct" || state === "incorrect";
  return (
    <button
      {...rest}
      type="button"
      className={cx("sp-option", className)}
      aria-pressed={state === "selected" ? true : undefined}
      data-state={state === "selected" ? undefined : state}
      aria-disabled={done ? true : undefined}
    >
      <span className="sp-option__key" aria-hidden>{letter}</span>
      <span className="sp-option__text">{children}</span>
      {state === "correct" ? <Icon name="check" size={20} label="Correct" /> : state === "incorrect" ? <Icon name="x" size={20} label="Incorrect" /> : null}
    </button>
  );
}
