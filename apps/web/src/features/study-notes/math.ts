/**
 * Find the maths in AI-written note text so it can be typeset. Models write formulas as LaTeX, sometimes inside
 * $…$ / \(…\) / \[…\] and sometimes bare ("t = \sqrt{C^2 - \frac{(D-d)^2}{2}}"), so both are handled.
 */
export type Segment = { kind: "text"; value: string } | { kind: "math"; value: string; display: boolean };

const DELIMITED = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^$\n]+?)\$/g;
// Where bare LaTeX starts: a \command, or a superscript / subscript group like x^{2} or a_{n}.
const TRIGGER = /\\[a-zA-Z]+|[A-Za-z0-9)\]}][\^_]\{/g;
const MATH_CHARS = new Set(" 0123456789=+-*/().,^_|<>[]'!:×÷±≤≥≈≠∞°%".split(""));
const isLetter = (c: string | undefined) => !!c && /[A-Za-z]/.test(c);
// A letter standing alone (a variable such as t, C, D) rather than part of a word.
const lone = (s: string, i: number) => isLetter(s[i]) && !isLetter(s[i - 1]) && !isLetter(s[i + 1]);
const looksLikeMath = (s: string) => /\\[a-zA-Z]+|[\^_=]/.test(s) || /^\s*[A-Za-z]\s*$/.test(s);

// Non-global copies for testing: .test() on a /g regex moves lastIndex, which matchAll would then inherit.
const HAS_DELIMITED = new RegExp(DELIMITED.source);
const HAS_TRIGGER = new RegExp(TRIGGER.source);

export function hasMath(text: string): boolean {
  return HAS_DELIMITED.test(text) || HAS_TRIGGER.test(text);
}

export function splitMath(text: string): Segment[] {
  const out: Segment[] = [];
  const pushText = (v: string) => {
    if (!v) return;
    const last = out[out.length - 1];
    if (last?.kind === "text") last.value += v;
    else out.push({ kind: "text", value: v });
  };
  let at = 0;
  DELIMITED.lastIndex = 0;
  for (const m of text.matchAll(DELIMITED)) {
    const inner = m[1] ?? m[2] ?? m[3] ?? m[4] ?? "";
    // "$5 and $10" is money, not maths: single-dollar spans must look like a formula.
    if (m[4] !== undefined && !looksLikeMath(inner)) continue;
    bare(text.slice(at, m.index), out, pushText);
    out.push({ kind: "math", value: inner.trim(), display: m[1] !== undefined || m[2] !== undefined });
    at = m.index! + m[0].length;
  }
  bare(text.slice(at), out, pushText);
  return out;
}

function bare(s: string, out: Segment[], pushText: (v: string) => void) {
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
    while (end > start && /[\s.,;:]/.test(s[end - 1])) end--;
    const expr = s.slice(start, end);
    if (!expr.trim()) continue;
    pushText(s.slice(from, start));
    out.push({ kind: "math", value: expr, display: false });
    from = end;
    TRIGGER.lastIndex = end;
  }
  pushText(s.slice(from));
}
