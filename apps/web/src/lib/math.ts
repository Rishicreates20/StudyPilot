/**
 * Find the maths in AI-written text so it can be typeset. Models write formulas as LaTeX, sometimes inside
 * $…$ / \(…\) / \[…\] and sometimes bare ("t = \sqrt{C^2 - \frac{(D-d)^2}{2}}"), and simple powers as plain
 * text ("O(V^2)"), so all three are handled. `Inline code` is left as it is.
 */
export type Segment =
  | { kind: "text"; value: string }
  | { kind: "math"; value: string; display: boolean }
  | { kind: "sup"; value: string };

// Inline code comes first so nothing inside it counts as maths. A $…$ span must hug its content on both sides (or pad
// both) and not run into a word or number, which keeps "$5 and $10" and code such as "$x = $y" as text.
const DELIMITED =
  /`[^`\n]+`|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$( [^$\n]+ |[^\s$](?:[^$\n]*[^\s$])?)\$(?![A-Za-z0-9])/g;
// Where bare LaTeX starts: a \command (two letters or more, so "\n" in a programming lesson is not one), or a
// superscript / subscript group like x^{2} or a_{n}.
const TRIGGER = /\\[a-zA-Z]{2,}|[A-Za-z0-9)\]}][\^_]\{/g;
// A plain-text power: V^2, 2^n, 10^-3, n^(1/2). "a ^ b" with spaces is left alone, since in code that is XOR.
const POWER = /([A-Za-z0-9)\]])\^(?:\(([^()\s][^()]*)\)|([-+]?\d+(?:\.\d+)?|[A-Za-z](?![A-Za-z0-9])))/g;
const MATH_CHARS = new Set(" 0123456789=+-*/().,^_|<>[]'!:×÷±≤≥≈≠∞°%".split(""));
const isLetter = (c: string | undefined) => !!c && /[A-Za-z]/.test(c);
// A letter standing alone (a variable such as t, C, D) rather than part of a word.
const lone = (s: string, i: number) => isLetter(s[i]) && !isLetter(s[i - 1]) && !isLetter(s[i + 1]);
// Without LaTeX in it, a $…$ span is still maths ("V + E", "n", "O(1)") unless it reads as prose or as a price.
const PROSE = /[A-Za-z]{2,}[\s,.]+[A-Za-z]{2,}|^\s*\d[\d.,]*\s+[A-Za-z]{2,}/;
const looksLikeMath = (s: string) => /\\[a-zA-Z]+|[\^_=]/.test(s) || !PROSE.test(s);

/** Whether the text holds a formula that needs KaTeX. Plain powers don't. */
export function hasMath(text: string): boolean {
  return splitMath(text).some((s) => s.kind === "math");
}

const SPOKEN: Record<string, string> = {
  ll: "much less than", gg: "much greater than", le: "at most", leq: "at most", ge: "at least", geq: "at least",
  ne: "not equal to", neq: "not equal to", approx: "approximately", times: "times", cdot: "times", div: "divided by",
  pm: "plus or minus", in: "in", to: "to", infty: "infinity", sum: "sum of", prod: "product of", int: "integral of",
};
const powerWord = (p: string) => (p === "2" ? " squared" : p === "3" ? " cubed" : ` to the power ${p}`);

/** The text as a screen reader should say it: no $ signs, braces or LaTeX commands. */
export function speakMath(text: string): string {
  return splitMath(text)
    .map((s) => {
      if (s.kind === "text") return s.value;
      if (s.kind === "sup") return powerWord(s.value);
      return s.value
        .replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "($1) over ($2)")
        .replace(/\\sqrt\s*\{([^{}]*)\}/g, "square root of ($1)")
        .replace(/\^(?:\{([^{}]*)\}|(\\?\w))/g, (_, group, one) => powerWord(group ?? one) + " ")
        .replace(/_(?:\{([^{}]*)\}|(\\?\w))/g, (_, group, one) => ` sub ${group ?? one} `)
        .replace(/\\(?:left|right|displaystyle|text|mathrm|mathbf)(?![a-zA-Z])/g, "")
        .replace(/\\([a-zA-Z]+)/g, (_, cmd) => ` ${SPOKEN[cmd] ?? cmd} `)
        .replace(/[\\{}]/g, " ")
        .replace(/\s+/g, " ")
        .replace(/ ([),])/g, "$1")
        .trim();
    })
    .join("");
}

export function splitMath(text: string): Segment[] {
  const out: Segment[] = [];
  const pushText = (v: string) => {
    if (!v) return;
    const last = out[out.length - 1];
    if (last?.kind === "text") last.value += v;
    else out.push({ kind: "text", value: v });
  };
  const pushPlain = (v: string) => {
    let from = 0;
    for (const m of v.matchAll(POWER)) {
      pushText(v.slice(from, m.index + m[1].length));
      out.push({ kind: "sup", value: (m[2] ?? m[3]).replace(/-/g, "\u2212") });
      from = m.index + m[0].length;
    }
    pushText(v.slice(from));
  };
  let at = 0;
  for (const m of text.matchAll(DELIMITED)) {
    if (m[0][0] === "`") {
      bare(text.slice(at, m.index), out, pushPlain);
      pushText(m[0]);
      at = m.index + m[0].length;
      continue;
    }
    const inner = m[1] ?? m[2] ?? m[3] ?? m[4] ?? "";
    // "$5 and $10" is money, not maths: single-dollar spans must look like a formula.
    if (m[4] !== undefined && !looksLikeMath(inner)) continue;
    bare(text.slice(at, m.index), out, pushPlain);
    out.push({ kind: "math", value: inner.trim(), display: m[1] !== undefined || m[2] !== undefined });
    at = m.index + m[0].length;
  }
  bare(text.slice(at), out, pushPlain);
  return out;
}

function bare(s: string, out: Segment[], pushPlain: (v: string) => void) {
  let from = 0;
  TRIGGER.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TRIGGER.exec(s))) {
    if (m.index < from) continue;
    let start = m.index;
    while (start > from && (MATH_CHARS.has(s[start - 1]) || lone(s, start - 1) || s[start - 1] === "{" || s[start - 1] === "}")) start--;
    let end = m.index;
    let depth = 0;
    while (end < s.length) {
      const c = s[end];
      if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (c === "\\") {
        end++;
        while (end < s.length && isLetter(s[end])) end++;
        continue;
      } else if (depth <= 0 && !MATH_CHARS.has(c) && !lone(s, end)) break;
      end++;
    }
    // Leave leading / trailing spaces and sentence punctuation in the text.
    while (start < end && /[\s,:]/.test(s[start])) start++;
    // "a" before a formula is the article, not a variable: "takes a 2^{n} table".
    start += /^[aA]\s+(?=[A-Za-z0-9\\(])/.exec(s.slice(start, end))?.[0].length ?? 0;
    while (end > start && /[\s.,;:]/.test(s[end - 1])) end--;
    const expr = s.slice(start, end);
    if (!expr.trim()) continue;
    pushPlain(s.slice(from, start));
    out.push({ kind: "math", value: expr, display: false });
    from = end;
    TRIGGER.lastIndex = end;
  }
  pushPlain(s.slice(from));
}
