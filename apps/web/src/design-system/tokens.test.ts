import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** Dark mode's rule: whatever is in front is lighter than what is behind it, and text stays readable on every layer. */
const css = readFileSync(fileURLToPath(new URL("./tokens.css", import.meta.url)), "utf8");

function block(start: string): Record<string, string> {
  const from = css.indexOf(start);
  if (from < 0) throw new Error(`tokens.css has no ${start}`);
  const body = css.slice(css.indexOf("{", from) + 1, css.indexOf("}", from));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1], m[2]]));
}

const page = block('\n[data-theme="dark"] {');
const popup = { ...page, ...block('[data-theme="dark"][data-theme] :is(.sp-sheet') };

function light(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("dark mode layers", () => {
  it("uses the three layer colours", () => {
    expect([page.canvas, page.surface, page["surface-elevated"]]).toEqual(["#000000", "#1c1c1e", "#3a3a3c"]);
  });

  it("gets lighter with every step forward", () => {
    const steps = [page.canvas, page.surface, page["surface-nested"], page["surface-elevated"], popup.surface, popup["surface-nested"]].map(light);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(new Set(steps).size).toBe(steps.length);
  });

  it.each([["page", page], ["pop-up", popup]])("keeps text readable on every %s ground", (_, t) => {
    const grounds = t === page ? ["canvas", "surface", "surface-nested", "panel-sage"] : ["surface-elevated", "surface", "surface-nested", "panel-sage"];
    for (const g of grounds) {
      for (const text of ["ink", "ink-muted", "primary-ink", "danger-ink"]) {
        expect(contrast(t[text], t[g]), `${text} on ${g}`).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(t["border-strong"], t[g]), `border-strong on ${g}`).toBeGreaterThanOrEqual(3);
    }
    for (const tint of ["primary", "mastered", "competent", "developing", "not-assessed", "danger"]) {
      expect(contrast(t[`${tint}-ink`], t[`${tint}-soft`]), `${tint}-ink on ${tint}-soft`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("matches the design-system package", () => {
    const json = JSON.parse(readFileSync(fileURLToPath(new URL("../../../../studypilot-design-system/tokens.json", import.meta.url)), "utf8"));
    const dark = Object.fromEntries(json.color.tokens.map((t: { name: string; value: { dark: string } }) => [t.name, t.value.dark]));
    expect(dark).toMatchObject(page);
    expect(json.color.elevated.dark).toEqual(block('[data-theme="dark"][data-theme] :is(.sp-sheet'));
  });
});
