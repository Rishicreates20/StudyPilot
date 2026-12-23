"use client";

import { Fragment, memo, useEffect, useState } from "react";
import "katex/dist/katex.min.css";
import { cx } from "@/design-system/utils";
import { splitMath } from "@/lib/math";

type Katex = typeof import("katex").default;
/** Whether an inline formula could be wider than a narrow card, so it needs its own scroll box. Others sit on the text's
 *  baseline and wrap at their operators; fractions, roots and the like can't wrap, so they get the box sooner. */
const isWide = (tex: string) => tex.length > 40 || (tex.length > 16 && /\\(?:[dt]?frac|sqrt|left|begin|text|over|under)/.test(tex));
let loaded: Katex | null = null;
let katexP: Promise<Katex> | null = null;
// The KaTeX script (and its fonts) load only when a text actually has maths, so plain pages stay light on data.
function loadKatex(): Promise<Katex> {
  katexP ??= import("katex").then(
    (k) => (loaded = k.default),
    (e) => {
      katexP = null; // offline or a dropped connection: the next formula tries again
      throw e;
    },
  );
  return katexP;
}

/**
 * AI-written text with any formulas typeset and plain powers raised. Until KaTeX loads (or if a formula can't be
 * read) the formula's source shows, without its $ signs. Use it for prose only, never for code. It renders several
 * inline pieces, so give it its own <p> or <span> inside a flex or grid parent. Memoised because the lesson timer re-renders the page every second.
 */
export const MathText = memo(function MathText({ text }: { text: string }) {
  const segments = splitMath(text);
  const math = segments.some((s) => s.kind === "math");
  const [katex, setKatex] = useState<Katex | null>(() => loaded);
  useEffect(() => {
    if (!math || katex) return;
    let live = true;
    loadKatex().then((k) => live && setKatex(() => k), () => {});
    return () => {
      live = false;
    };
  }, [math, katex]);
  return (
    <>
      {segments.map((s, i) => {
        if (s.kind === "text") return <Fragment key={i}>{s.value}</Fragment>;
        if (s.kind === "sup") return <sup key={i} className="app-sup">{s.value}</sup>;
        let html: string | null = null;
        try {
          html = katex?.renderToString(s.value, { displayMode: s.display, throwOnError: true, output: "htmlAndMathml", strict: "ignore" }) ?? null;
        } catch {}
        if (html === null) return <Fragment key={i}>{s.value}</Fragment>;
        return <span key={i} className={cx("app-math", s.display ? "app-math--display" : isWide(s.value) && "app-math--long")} dangerouslySetInnerHTML={{ __html: html }} />;
      })}
    </>
  );
});

/** Selected text with each formula once, as $LaTeX$. KaTeX holds a formula twice (visual and MathML), so a plain
 *  selection would repeat it. */
export function selectedText(sel: Selection): string {
  if (!sel.rangeCount) return "";
  const part = sel.getRangeAt(0).cloneContents();
  const formulas = part.querySelectorAll(".katex");
  if (!formulas.length) return sel.toString();
  formulas.forEach((k) => {
    const tex = k.querySelector("annotation")?.textContent;
    k.replaceWith(tex ? `$${tex}$` : (k.querySelector(".katex-html") ?? k).textContent ?? "");
  });
  // Blocks lose their line breaks in a fragment; a space keeps their words apart.
  part.querySelectorAll("p, li, h2, h3, dt, dd").forEach((b) => b.append(" "));
  return part.textContent ?? "";
}
