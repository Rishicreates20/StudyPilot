import type { TourName } from "./steps";

/**
 * Which tours a learner has had. The profile (preferences.tours_seen) carries it between devices; this browser's copy
 * covers a save that failed. "Show me around" on Profile asks for them again.
 */
const seenKey = (userId: string) => `studypilot-tours-seen:${userId}`;
const REPLAY_KEY = "studypilot-tours-replay";

function read(store: () => Storage, key: string): string[] {
  try {
    const v: unknown = JSON.parse(store().getItem(key) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function write(store: () => Storage, key: string, value: string[]) {
  try {
    store().setItem(key, JSON.stringify(value));
  } catch {}
}
const local = () => window.localStorage;
const tab = () => window.sessionStorage;

export const seenHere = (userId: string, name: TourName) => read(local, seenKey(userId)).includes(name);
export const rememberSeen = (userId: string, name: TourName) =>
  write(local, seenKey(userId), [...new Set([...read(local, seenKey(userId)), name])]);

export const replayAsked = (name: TourName) => read(tab, REPLAY_KEY).includes(name);
export const askReplay = () => write(tab, REPLAY_KEY, ["today", "lesson"] satisfies TourName[]);
export const clearReplay = (name: TourName) => write(tab, REPLAY_KEY, read(tab, REPLAY_KEY).filter((n) => n !== name));
