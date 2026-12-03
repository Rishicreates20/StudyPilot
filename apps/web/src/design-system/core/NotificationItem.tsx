import type { NotificationItemProps } from "../types";
import { cx } from "../utils";
import { Illustration } from "./Illustration";
import { Starburst } from "./Starburst";

/** Unread items are tinted primary-soft with a dot; times are relative. */
export function NotificationItem({ title, body, time, unread, illustration, icon, tone = "primary", action, href, onClick, className }: NotificationItemProps) {
  const cls = cx("sp-notif", unread && "sp-notif--unread", (href || onClick) && "sp-notif--action", className);
  const inner = (
    <>
      {illustration ? <Illustration name={illustration} size={44} background={false} /> : <Starburst tone={tone} icon={icon || "bell"} size={44} />}
      <span className="sp-notif__main">
        <span className="sp-notif__title">{unread ? <span className="sp-sr">Unread: </span> : null}{title}</span>
        {body ? <span className="sp-notif__body">{body}</span> : null}
        {time ? <span className="sp-notif__time">{time}</span> : null}
      </span>
      {unread ? <span className="sp-notif__dot" aria-hidden /> : null}
      {action || null}
    </>
  );
  if (href) return <a className={cls} href={href} onClick={onClick}>{inner}</a>;
  if (onClick) return <button type="button" className={cls} onClick={onClick}>{inner}</button>;
  return <div className={cls}>{inner}</div>;
}
