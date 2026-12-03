import type { ProfileCardProps } from "../types";
import { cx } from "../utils";
import { Avatar } from "./Avatar";
import { Badge } from "./Badge";
import { CountUp } from "./CountUp";
import { IconButton } from "./IconButton";

/** Shows only details the learner gave. */
export function ProfileCard({ user, onEdit, onEditPhoto, className }: ProfileCardProps) {
  const u = user || { name: "" };
  return (
    <section className={cx("sp-profile", className)} aria-label="Profile">
      <div className="sp-profile__head">
        <Avatar name={u.name} illustration={u.avatar} size={72} onEdit={onEditPhoto} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <h2 className="sp-profile__name">{u.name}</h2>
          {u.email ? <p className="sp-profile__meta">{u.email}</p> : null}
          <div className="sp-profile__tags">
            {u.role ? <Badge tone="primary" icon="graduation-cap">{u.role}</Badge> : null}
            {u.plan ? <Badge tone="neutral">{u.plan}</Badge> : null}
            {u.synced === false ? (
              <Badge tone="developing" icon="cloud-off">This device only</Badge>
            ) : u.synced ? (
              <Badge tone="mastered" icon="cloud">Synced</Badge>
            ) : null}
          </div>
        </div>
        {onEdit ? <IconButton icon="pencil" label="Edit profile" variant="secondary" onClick={onEdit} /> : null}
      </div>
      {u.details && u.details.length ? (
        <dl className="sp-profile__details">
          {u.details.map((d) => (
            <div key={d[0]}><dt>{d[0]}</dt><dd>{d[1]}</dd></div>
          ))}
        </dl>
      ) : null}
      {u.stats && u.stats.length ? (
        <div className="sp-profile__stats">
          {u.stats.map((st) => (
            <div key={st[1]}>
              <strong className="sp-display">{typeof st[0] === "number" ? <CountUp value={st[0]} /> : st[0]}</strong>
              <span>{st[1]}</span>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
