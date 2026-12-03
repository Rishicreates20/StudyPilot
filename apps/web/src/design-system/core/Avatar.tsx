import type { AvatarProps } from "../types";
import { cx } from "../utils";
import { Icon } from "./Icon";
import { Illustration } from "./Illustration";

/** Illustrated (student / mentor) or initials avatar. */
export function Avatar({ name, illustration, tone = "lilac", size = 48, onEdit, status, className }: AvatarProps) {
  const initials = (name || "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return (
    <span className={cx("sp-avatar", "sp-avatar--" + tone, className)} style={{ width: size, height: size, fontSize: Math.round(size * 0.46) }} role="img" aria-label={name || "Avatar"}>
      {illustration ? <Illustration name={illustration} size={size} /> : <span aria-hidden>{initials || "?"}</span>}
      {onEdit ? (
        <button type="button" className="sp-avatar__edit sp-focus" aria-label="Change photo" onClick={onEdit}><Icon name="camera" size={14} /></button>
      ) : null}
      {status ? <span className="sp-avatar__status" aria-hidden /> : null}
    </span>
  );
}
