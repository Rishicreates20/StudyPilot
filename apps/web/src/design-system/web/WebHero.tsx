import type { WebHeroProps } from "../types";
import { cx } from "../utils";
import { Scene } from "../core/Scene";

/** Website only. display-hero headline beside a Scene on its stage. */
export function WebHero({ eyebrow, title, description, actions, note, scene, sceneLabel, art, className }: WebHeroProps) {
  return (
    <section className={cx("sp-whero", className)}>
      <div className="sp-whero__text">
        {eyebrow ? <p className="sp-whero__eyebrow">{eyebrow}</p> : null}
        <h1 className="sp-whero__title">{title}</h1>
        {description ? <p className="sp-whero__desc">{description}</p> : null}
        {actions ? <div className="sp-whero__actions">{actions}</div> : null}
        {note ? <p className="sp-whero__note">{note}</p> : null}
      </div>
      <div className="sp-whero__art">{art || <Scene name={scene || "home"} label={sceneLabel} />}</div>
    </section>
  );
}
