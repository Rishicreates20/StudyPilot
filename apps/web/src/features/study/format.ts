import type { IconName } from "@/components/ds";
import type { Playlist, PlaylistItem } from "@/lib/api/types";
import { minutesLabel, plural } from "@/lib/format";

export const CATEGORY_LABEL: Record<string, string> = {
  lecture: "lecture", reading: "reading", practice: "practice", lesson: "lesson", quiz: "quiz", revision: "revision", task: "task",
};

export function playlistMeta(p: Playlist): string {
  const parts = Object.entries(p.categories)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([c, n]) => plural(n, CATEGORY_LABEL[c] ?? c));
  if (!p.item_count) return "Empty";
  return [`${p.done_count} of ${p.item_count} done`, ...parts, p.total_minutes ? minutesLabel(p.total_minutes) : null].filter(Boolean).join(" · ");
}


export const CATEGORY_ICON: Record<string, IconName> = {
  lecture: "play", reading: "book-open", practice: "target", lesson: "graduation-cap", quiz: "circle-check",
  revision: "layers", task: "list-checks",
};

export const CATEGORY_TONE: Record<string, "lilac" | "sun" | "coral" | "primary" | "sage"> = {
  lecture: "coral", reading: "primary", practice: "sun", lesson: "lilac", quiz: "sun", revision: "sage", task: "primary",
};

export function itemCategoryLabel(i: Pick<PlaylistItem, "category">): string {
  const l = CATEGORY_LABEL[i.category] ?? i.category;
  return l[0].toUpperCase() + l.slice(1);
}
