import { describe, expect, it } from "vitest";
import { PERCH, flightFrames, isNewLearner, placeCard, spotlight, type Box } from "./logic";
import { TOURS } from "./steps";

const now = Date.parse("2026-12-23T00:00:00Z");
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };
const card = { width: 340, height: 180 };

const overlaps = (hole: Box, at: { x: number; y: number }) =>
  at.x < hole.left + hole.width && at.x + card.width > hole.left && at.y < hole.top + hole.height && at.y + card.height > hole.top;

describe("isNewLearner", () => {
  it("covers recent sign-ups and anyone who hasn't finished a lesson", () => {
    expect(isNewLearner("2026-12-20T00:00:00Z", 3, now)).toBe(true);
    expect(isNewLearner("2026-10-01T00:00:00Z", 0, now)).toBe(true);
  });
  it("leaves established learners alone, also when progress couldn't load", () => {
    expect(isNewLearner("2026-10-01T00:00:00Z", 5, now)).toBe(false);
    expect(isNewLearner("2026-10-01T00:00:00Z", undefined, now)).toBe(false);
    expect(isNewLearner("not a date", 5, now)).toBe(false);
  });
});

describe("placeCard", () => {
  const cases: [string, Box, typeof phone][] = [
    ["a panel at the top of a phone", { left: 16, top: 90, width: 358, height: 330 }, phone],
    ["a tab in the phone's bottom bar", { left: 292, top: 780, width: 90, height: 60 }, phone],
    ["a desktop sidebar item", { left: 16, top: 160, width: 232, height: 44 }, desktop],
    ["a button at the bottom right of a desktop", { left: 1200, top: 820, width: 200, height: 52 }, desktop],
  ];
  it.each(cases)("stays on screen and clear of %s", (_, target, view) => {
    const hole = spotlight(target, view);
    const at = placeCard(hole, card, view);
    expect(overlaps(hole, at)).toBe(false);
    expect(at.x).toBeGreaterThanOrEqual(0);
    expect(at.x + card.width).toBeLessThanOrEqual(view.width);
    expect(at.y).toBeGreaterThanOrEqual(PERCH);
    expect(at.y + card.height).toBeLessThanOrEqual(view.height);
  });
  it("pins to the bottom when the control fills the screen", () => {
    const hole = spotlight({ left: 0, top: -200, width: 390, height: 1400 }, phone);
    expect(hole.height).toBeLessThanOrEqual(phone.height);
    expect(placeCard(hole, card, phone).y + card.height).toBeLessThanOrEqual(phone.height);
  });
});

it("the plane leaves from one stop, arcs over, and lands level on the next", () => {
  const from = { x: 0, y: 500 };
  const to = { x: 300, y: 400 };
  const f = flightFrames(from, to);
  expect(f[0]).toEqual({ ...from, tilt: 0 });
  expect(f.at(-1)).toEqual({ ...to, tilt: 0 });
  expect(Math.min(...f.map((p) => p.y))).toBeLessThan(400);
});

it("each tour is short enough to finish", () => {
  for (const steps of Object.values(TOURS)) expect(steps.length).toBeLessThanOrEqual(5);
});
