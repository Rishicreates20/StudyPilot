/** The parts of the tour that don't touch the page: who sees it, where its card goes, how the plane flies. */

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}
export interface Point {
  x: number;
  y: number;
}
export interface Size {
  width: number;
  height: number;
}

export const NEW_LEARNER_DAYS = 14;

/** New to StudyPilot: joined in the last two weeks, or hasn't finished a lesson yet. */
export function isNewLearner(createdAt: string, lessonsCompleted: number | undefined, now = Date.now()): boolean {
  if (lessonsCompleted === 0) return true;
  const joined = Date.parse(createdAt);
  return Number.isFinite(joined) && now - joined < NEW_LEARNER_DAYS * 86_400_000;
}

/** Space between the highlighted control and its edge, the card and the control, and the card and the screen. */
const PAD = 8;
const GAP = 20;
const EDGE = 16;
/** The plane sits on the card's top corner, so the card keeps this much room above it. */
export const PERCH = 28;

const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), Math.max(min, max));

/** The opening in the scrim: the control plus some padding, kept on screen. */
export function spotlight(target: Box, view: Size): Box {
  const left = clamp(target.left - PAD, 4, view.width - 4);
  const top = clamp(target.top - PAD, 4, view.height - 4);
  const right = clamp(target.left + target.width + PAD, left, view.width - 4);
  const bottom = clamp(target.top + target.height + PAD, top, view.height - 4);
  return { left, top, width: right - left, height: bottom - top };
}

/** The card's top-left corner: below the opening, else above it, else beside it, else pinned to the bottom. */
export function placeCard(hole: Box, card: Size, view: Size): Point {
  const maxX = view.width - card.width - EDGE;
  const maxY = view.height - card.height - EDGE;
  const centred = clamp(hole.left + hole.width / 2 - card.width / 2, EDGE, maxX);
  const right = hole.left + hole.width + GAP;
  // A sidebar item: the card reads better next to it than under it, over the other items.
  if (hole.left < view.width * 0.25 && hole.width < view.width * 0.25 && right <= maxX) {
    return { x: right, y: clamp(hole.top, PERCH + EDGE, maxY) };
  }
  const below = hole.top + hole.height + GAP;
  if (below <= maxY) return { x: centred, y: below };
  const above = hole.top - GAP - card.height;
  if (above >= PERCH) return { x: centred, y: above };
  if (right <= maxX) return { x: right, y: clamp(hole.top, PERCH + EDGE, maxY) };
  const left = hole.left - GAP - card.width;
  if (left >= EDGE) return { x: left, y: clamp(hole.top, PERCH + EDGE, maxY) };
  return { x: centred, y: maxY };
}

/** The middle control point of the plane's arc: above the straight line, more so on a longer flight. */
export function arcControl(from: Point, to: Point): Point {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  return { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - clamp(distance * 0.3, 24, 140) };
}

/** Points along the arc, with the plane's nose tipping up as it climbs and levelling out as it lands. */
export function flightFrames(from: Point, to: Point, steps = 16): (Point & { tilt: number })[] {
  const c = arcControl(from, to);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const u = 1 - t;
    const slope = 2 * u * (c.y - from.y) + 2 * t * (to.y - c.y);
    return {
      x: u * u * from.x + 2 * u * t * c.x + t * t * to.x,
      y: u * u * from.y + 2 * u * t * c.y + t * t * to.y,
      tilt: i === 0 || i === steps ? 0 : clamp(slope / 12, -18, 18),
    };
  });
}
