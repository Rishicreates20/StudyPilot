"use client";

import { useSyncExternalStore } from "react";
import { useMe } from "./api/queries";

/**
 * Low-bandwidth mode (blueprint v1.1 P3): text first, system fonts instead of ~2 MB of web fonts, no motion, videos
 * only when asked for (with a data estimate), "save for later" in place of play, and less background refreshing.
 * StudyPilot never downloads videos: lectures always play on the provider's own player.
 */
export const LOW_DATA_KEY = "studypilot-low-data";
export const LOW_DATA_ATTR = "data-low-data";
export const WATCH_LATER = "Watch on Wi-Fi";

/** Rough YouTube data use per second of video, in megabytes (360p ≈ 0.6 Mbit/s, 144p ≈ 0.1 Mbit/s). */
const MB_PER_SECOND = { "144p": 0.1 / 8, "360p": 0.6 / 8, "720p": 2.5 / 8 } as const;
export type VideoQuality = keyof typeof MB_PER_SECOND;

export function videoDataMB(seconds?: number | null, quality: VideoQuality = "360p"): number | null {
  if (!seconds || seconds <= 0) return null;
  const mb = seconds * MB_PER_SECOND[quality];
  return mb < 10 ? Math.max(1, Math.round(mb)) : Math.round(mb / 5) * 5;
}

/** "About 45 MB at 360p", or undefined when the length isn't known. */
export function dataLabel(seconds?: number | null, quality: VideoQuality = "360p"): string | undefined {
  const mb = videoDataMB(seconds, quality);
  return mb == null ? undefined : `About ${mb} MB at ${quality}`;
}

type Conn = { saveData?: boolean; effectiveType?: string; addEventListener?: (t: string, f: () => void) => void; removeEventListener?: (t: string, f: () => void) => void };
const conn = (): Conn | undefined => (typeof navigator !== "undefined" ? (navigator as Navigator & { connection?: Conn }).connection : undefined);

/** The browser or OS asked to save data (Data Saver, Lite mode) or the connection is 2G. */
export function browserWantsLowData(): boolean {
  const c = conn();
  return !!c && (c.saveData === true || c.effectiveType === "slow-2g" || c.effectiveType === "2g");
}

function subscribe(onChange: () => void) {
  const c = conn();
  c?.addEventListener?.("change", onChange);
  return () => c?.removeEventListener?.("change", onChange);
}

/** Marks <html> so the CSS can drop web fonts and motion, and remembers it for the next page load. */
export function applyLowData(on: boolean) {
  try {
    if (on) {
      document.documentElement.setAttribute(LOW_DATA_ATTR, "on");
    } else {
      document.documentElement.removeAttribute(LOW_DATA_ATTR);
    }
  } catch {}
}

export function rememberLowData(setting: boolean) {
  try {
    if (setting) localStorage.setItem(LOW_DATA_KEY, "1");
    else localStorage.removeItem(LOW_DATA_KEY);
  } catch {}
}

/** Whether low-data mode is on: the learner's setting, or the browser asking to save data. */
export function useLowData(): { on: boolean; setting: boolean; fromBrowser: boolean; ready: boolean } {
  const me = useMe({ staleTime: 5 * 60_000 });
  const fromBrowser = useSyncExternalStore(subscribe, browserWantsLowData, () => false);
  const setting = !!me.data?.preferences?.low_bandwidth;
  return { on: setting || fromBrowser, setting, fromBrowser, ready: !!me.data };
}
