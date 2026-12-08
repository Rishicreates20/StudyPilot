import { describe, expect, it } from "vitest";
import { hasMath, splitMath } from "./math";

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
