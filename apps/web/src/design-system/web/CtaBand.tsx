import type { CtaBandProps } from "../types";
import { cx } from "../utils";
import { Illustration } from "../core/Illustration";

/** Website only. Closing call to action with one animated illustration. */
export function CtaBand({ title, description, actions, illustration, className }: CtaBandProps) {
  return (
    <section className={cx("sp-cta", className)}>
      <div className="sp-cta__art"><Illustration name={illustration || "plane"} size={140} animated float /></div>
      <div className="sp-cta__text">
        <h2 className="sp-cta__title">{title}</h2>
        {description ? <p className="sp-cta__desc">{description}</p> : null}
      </div>
      {actions ? <div className="sp-cta__actions">{actions}</div> : null}
    </section>
  );
}
