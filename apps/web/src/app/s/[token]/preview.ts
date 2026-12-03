import { env, isDemo } from "@/lib/env";

/** Server-side read for link previews only (header keeps it out of the view count). */
export async function fetchCardForPreview(token: string) {
  if (isDemo || !/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  try {
    const r = await fetch(`${env.apiBaseUrl}/api/v1/public/share/${token}`, {
      headers: { "X-StudyPilot-Preview": "1" },
      next: { revalidate: 300 },
    });
    if (!r.ok) return null;
    return (await r.json()) as { learner_name: string | null; goal_title: string; progress_percent: number; streak_days: number; topics_completed: number; topics_total: number };
  } catch {
    return null;
  }
}
