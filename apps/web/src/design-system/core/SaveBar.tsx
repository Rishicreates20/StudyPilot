import type { SaveBarProps } from "../types";
import { cx } from "../utils";
import { Button } from "./Button";
import { Icon } from "./Icon";

/** Unsaved changes → Saving… → All changes saved. */
export function SaveBar({ state = "dirty", onSave, onDiscard, message, saveLabel, className }: SaveBarProps) {
  if (state === "idle") return null;
  const msg =
    state === "saving" ? "Saving…" : state === "saved" ? "All changes saved" : state === "error" ? "Couldn't save. Check your connection." : message || "You have unsaved changes";
  const icon = state === "saved" ? "circle-check" : state === "error" ? "circle-alert" : state === "saving" ? "refresh-cw" : "save";
  return (
    <div className={cx("sp-savebar", "sp-savebar--" + state, className)} role={state === "error" ? "alert" : "status"}>
      <Icon name={icon} size={18} className={state === "saving" ? "sp-spin" : undefined} />
      <span className="sp-savebar__msg">{msg}</span>
      {state === "dirty" || state === "error" ? (
        <span className="sp-savebar__actions">
          {onDiscard ? <Button variant="ghost" size="sm" onClick={onDiscard}>Discard</Button> : null}
          <Button size="sm" icon="save" onClick={onSave}>{state === "error" ? "Try again" : saveLabel || "Save changes"}</Button>
        </span>
      ) : null}
    </div>
  );
}
