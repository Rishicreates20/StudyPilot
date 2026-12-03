import type { FeatureGridProps } from "../types";
import { cx, type CSSVars } from "../utils";
import { Illustration } from "../core/Illustration";

const TONES = ["sage", "lilac", "sky", "sun", "coral", "sage"] as const;

/** Website only. Feature cards with 88px illustrations; they rise in one after another. */
export function FeatureGrid({ features = [], className }: FeatureGridProps) {
  return (
    <div className={cx("sp-features", className)}>
      {features.map((f, i) => {
        const style: CSSVars = { "--i": i };
        return (
          <article key={i} className="sp-feature sp-enter" style={style}>
            <span className={"sp-feature__art sp-feature__art--" + (f.tone || TONES[i % 6])}>
              <Illustration name={f.illustration} size={88} background={false} />
            </span>
            <h3 className="sp-feature__title">{f.title}</h3>
            <p className="sp-feature__body">{f.body}</p>
          </article>
        );
      })}
    </div>
  );
}
