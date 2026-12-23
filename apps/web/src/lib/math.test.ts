import { describe, expect, it } from "vitest";
import { hasMath, speakMath, splitMath } from "./math";

describe("splitMath", () => {
  it("finds bare LaTeX inside a sentence", () => {
    expect(splitMath("Calculate using the formula t = \\sqrt{C^2 - \\frac{(D-d)^2}{2}}.")).toEqual([
      { kind: "text", value: "Calculate using the formula " },
      { kind: "math", value: "t = \\sqrt{C^2 - \\frac{(D-d)^2}{2}}", display: false },
      { kind: "text", value: "." },
    ]);
  });

  it("treats a whole bare formula as maths", () => {
    expect(splitMath("t = \\sqrt{C^2 - \\frac{(D-d)^2}{2}}")).toEqual([
      { kind: "math", value: "t = \\sqrt{C^2 - \\frac{(D-d)^2}{2}}", display: false },
    ]);
  });

  it("reads delimited maths and leaves money alone", () => {
    expect(splitMath("Ratio $N_1/N_2 = T_2/T_1$ costs $5 and $10")).toEqual([
      { kind: "text", value: "Ratio " },
      { kind: "math", value: "N_1/N_2 = T_2/T_1", display: false },
      { kind: "text", value: " costs $5 and $10" },
    ]);
    expect(splitMath("the span length $t$ sets tension")[1]).toEqual({ kind: "math", value: "t", display: false });
    expect(splitMath("$$E = mc^2$$")).toEqual([{ kind: "math", value: "E = mc^2", display: true }]);
    expect(splitMath("as \\(v = \\omega r\\) shows")[1]).toEqual({ kind: "math", value: "v = \\omega r", display: false });
  });

  it("gives the same result after hasMath has run", () => {
    const t = "Velocity ratio $\\frac{N_1}{N_2} = \\frac{D_2}{D_1}$ ignoring slip.";
    expect(hasMath(t)).toBe(true);
    expect(hasMath(t)).toBe(true);
    expect(splitMath(t)).toEqual([
      { kind: "text", value: "Velocity ratio " },
      { kind: "math", value: "\\frac{N_1}{N_2} = \\frac{D_2}{D_1}", display: false },
      { kind: "text", value: " ignoring slip." },
    ]);
  });

  it("leaves plain text and plain numbers alone", () => {
    const plain = "1/16” per 12” of drive center distance";
    expect(splitMath(plain)).toEqual([{ kind: "text", value: plain }]);
    expect(hasMath(plain)).toBe(false);
    expect(hasMath("x^{2} + 1")).toBe(true);
  });
});

describe("splitMath in quizzes and lessons", () => {
  const kinds = (t: string) => splitMath(t).map((s) => (s.kind === "text" ? s.value : `<${s.kind}:${s.value}>`)).join("");

  it("reads the graph question from the bug report", () => {
    expect(kinds("a sparse graph with $V$ vertices and $E$ edges where $E \\ll V^2$, what")).toBe(
      "a sparse graph with <math:V> vertices and <math:E> edges where <math:E \\ll V^2>, what",
    );
    expect(kinds("uses O(V + E) space, a matrix uses O(V^2) space.")).toBe("uses O(V + E) space, a matrix uses O(V<sup:2>) space.");
    expect(kinds("$V + E$, $O(1)$, $dp[i]$")).toBe("<math:V + E>, <math:O(1)>, <math:dp[i]>");
  });

  it("raises plain powers without loading KaTeX", () => {
    expect(kinds("2^n, n^k, 10^-3, x^(n-1), (a+b)^2")).toBe("2<sup:n>, n<sup:k>, 10<sup:−3>, x<sup:n−1>, (a+b)<sup:2>");
    expect(hasMath("O(V^2)")).toBe(false);
  });

  it("leaves code, prices and escapes alone", () => {
    for (const t of [
      "`a^b` and `$x$`", "a ^ b is XOR", "press ^C", "PHP: $x = $y + 1", "$a+$b", "end lines with \\n or \\t",
      "from $5 to $10", "$5 a day, or 10$", "$5 or 10$",
    ]) expect(kinds(t)).toBe(t);
  });

  it("keeps the article out of a bare formula", () => {
    expect(kinds("takes a 2^{n} table")).toBe("takes a <math:2^{n}> table");
  });
});

describe("speakMath", () => {
  it("reads formulas as words for screen readers", () => {
    expect(speakMath("where $E \\ll V^2$, so")).toBe("where E much less than V squared, so");
    expect(speakMath("O(V^2) or $O(n^{k})$")).toBe("O(V squared) or O(n to the power k)");
    expect(speakMath("$\\frac{E}{V}$ and $\\sqrt{x_1}$")).toBe("(E) over (V) and square root of (x sub 1)");
    expect(speakMath("costs $5 and $10")).toBe("costs $5 and $10");
  });
});
