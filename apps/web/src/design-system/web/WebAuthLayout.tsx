import type { WebAuthLayoutProps } from "../types";
import { cx } from "../utils";
import { Logo } from "../core/Logo";
import { Scene } from "../core/Scene";

/** Website only. Form column beside a sage art column with the scene. */
export function WebAuthLayout({ title, description, scene, quote, quoteBy, topRight, homeHref, footer, children, className }: WebAuthLayoutProps) {
  return (
    <div className={cx("sp-wauth", className)}>
      <div className="sp-wauth__form">
        <div className="sp-wauth__top"><Logo size="md" href={homeHref || "#"} />{topRight || null}</div>
        <div className="sp-wauth__body">
          <h1 className="sp-wauth__title">{title}</h1>
          {description ? <p className="sp-wauth__desc">{description}</p> : null}
          {children}
        </div>
        {footer || null}
      </div>
      <aside className="sp-wauth__art sp-grid">
        <div className="sp-wauth__scene"><Scene name={scene || "signin"} /></div>
        {quote ? (
          <figure className="sp-wauth__quote">
            <blockquote>{quote}</blockquote>
            {quoteBy ? <figcaption>{quoteBy}</figcaption> : null}
          </figure>
        ) : null}
      </aside>
    </div>
  );
}
