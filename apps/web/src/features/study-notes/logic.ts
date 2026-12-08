import type { StudyGuide, StudyProgress, StudySection } from "@/lib/api/types";

export const LEVELS: Record<number, string> = { 1: "Recall", 2: "Applied", 3: "Tricky" };

/** "p. 4" / "pp. 3–5" for a section, or "" when the source has no pages. */
export function pageRange(first?: number | null, last?: number | null): string {
  if (first == null) return "";
  return last == null || last === first ? `p. ${first}` : `pp. ${first}–${last}`;
}

/** Practice score across the whole note: questions answered and answered right. */
export function score(guide: StudyGuide): { answered: number; right: number; total: number } {
  let answered = 0, right = 0, total = 0;
  for (const s of guide.sections) {
    for (const q of s.notes?.questions ?? []) {
      total++;
      const a = guide.progress.answers[q.id];
      if (a === undefined) continue;
      answered++;
      if (a === q.answer_index) right++;
    }
  }
  return { answered, right, total };
}

/** The section to open first: the first one not yet revised, else the first. */
export function startSection(guide: StudyGuide): StudySection | undefined {
  return guide.sections.find((s) => !guide.progress.revised.includes(s.id)) ?? guide.sections[0];
}

/** The next section still to be written after `id`, to prepare in the background while the learner reads. */
export function nextPending(guide: StudyGuide, id: string): StudySection | undefined {
  const i = guide.sections.findIndex((s) => s.id === id);
  return guide.sections.slice(i + 1).find((s) => s.status === "pending");
}

export function withSection(guide: StudyGuide, section: StudySection): StudyGuide {
  return { ...guide, sections: guide.sections.map((s) => (s.id === section.id ? section : s)) };
}

export function withProgress(guide: StudyGuide, progress: StudyProgress): StudyGuide {
  return { ...guide, progress };
}

/** Optimistic progress change, mirrored by PATCH /documents/{id}/study/progress. */
export function applyProgress(
  p: StudyProgress,
  change: { answer?: { question_id: string; choice: number } | null; revised?: { section_id: string; done: boolean } | null },
): StudyProgress {
  let { answers, revised } = p;
  if (change.answer) answers = { ...answers, [change.answer.question_id]: change.answer.choice };
  if (change.revised) {
    revised = revised.filter((s) => s !== change.revised!.section_id);
    if (change.revised.done) revised = [...revised, change.revised.section_id];
  }
  return { answers, revised };
}

export const QUICK_ASKS = ["Explain this simply", "Give a real-world example", "What will the exam ask here?", "Make a mnemonic for this"];
