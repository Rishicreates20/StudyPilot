/**
 * Pure logic for evaluating daily streak records and note messages on the Today dashboard.
 */

export interface StreakStatus {
  /** True when the learner has studied today and reached or matched their all-time best streak. */
  isNewRecord: boolean;
  /** Encouraging copy shown below the streak heading. */
  noteText: string;
  /** Show the previous best badge when the current streak is below the all-time best. */
  showBestBadge: boolean;
}

export function evaluateStreak(streak: number, best: number, studiedToday: boolean): StreakStatus {
  const isNewRecord = studiedToday && streak > 0 && streak >= best;
  let noteText: string;
  if (!studiedToday && streak > 0) {
    noteText = `Study today to make it ${streak + 1}.`;
  } else if (!studiedToday) {
    noteText = "Study today to start a new streak.";
  } else if (streak >= best && streak > 1) {
    noteText = "Your best streak yet. Come back tomorrow to keep it going.";
  } else if (streak === 1 && best <= 1) {
    noteText = "First streak record set! Come back tomorrow to make it 2.";
  } else {
    noteText = "Done for today. Come back tomorrow to keep it going.";
  }
  return {
    isNewRecord,
    noteText,
    showBestBadge: best > streak,
  };
}
