import type { WebStepsProps } from "../types";
import { cx, type CSSVars } from "../utils";

/** Website only. Numbered "how it works" route. */
export function WebSteps({ steps = [], className }: WebStepsProps) {
  const style: CSSVars = { "--n": steps.length };
  return (
    <ol className={cx("sp-wsteps", className)} style={style}>
      {steps.map((st, i) => (
        <li key={i} className="sp-wstep">
          <span className="sp-wstep__node" aria-hidden>{i + 1}</span>
          <h3 className="sp-wstep__title">{st.title}</h3>
          <p className="sp-wstep__body">{st.body}</p>
        </li>
      ))}
    </ol>
  );
}
