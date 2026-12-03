import type { TopicRowProps } from "../types";
import { cx } from "../utils";
import { Illustration } from "./Illustration";
import { Starburst } from "./Starburst";

export function TopicRow({ title, meta, icon, illustration, animated, tone = "primary", badge, action, className }: TopicRowProps) {
  return (
    <div className={cx("sp-row", className)}>
      {illustration ? (
        <Illustration name={illustration} size={48} animated={animated} background={false} />
      ) : icon ? (
        <Starburst tone={tone} icon={icon} size={44} />
      ) : null}
      <div className="sp-row__main">
        <h3 className="sp-row__title">{title}</h3>
        {meta ? <p className="sp-row__meta">{meta}</p> : null}
      </div>
      {badge || null}
      {action || null}
    </div>
  );
}
