"use client";

import { Fragment, useEffect, useState } from "react";
import "katex/dist/katex.min.css";
import { hasMath, splitMath } from "./math";

type Katex = typeof import("katex").default;
let katexP: Promise<Katex> | null = null;
// The KaTeX script (and its fonts) load only when a note actually has maths, so plain notes stay light on data.
function loadKatex(): Promise<Katex> {
  katexP ??= import("katex").then((k) => k.default);
  return katexP;
}

/** Note text with any formulas typeset. Until KaTeX loads (or if a formula can't be read) the raw text shows. */
export function MathText({ text }: { text: string }) {
  const math = hasMath(text);
  const [katex, setKatex] = useState<Katex | null>(null);
  useEffect(() => {
    if (!math || katex) return;
    let live = true;
    loadKatex().then((k) => live && setKatex(() => k), () => {});
    return () => {
      live = false;
    };
  }, [math, katex]);
  if (!math || !katex) return <>{text}</>;
  return (
    <>
      {splitMath(text).map((s, i) => {
        if (s.kind === "text") return <Fragment key={i}>{s.value}</Fragment>;
        let html: string;
        try {
          html = katex.renderToString(s.value, { displayMode: s.display, throwOnError: true, output: "htmlAndMathml", strict: "ignore" });
        } catch {
          return <Fragment key={i}>{s.value}</Fragment>;
        }
        return <span key={i} className={s.display ? "study-math study-math--display" : "study-math"} dangerouslySetInnerHTML={{ __html: html }} />;
      })}
    </>
  );
}
