import { test } from "vitest";
import assert from "node:assert/strict";
import { evaluateStreak } from "./streak";

test("detects a new daily streak record when studied today and streak >= best", () => {
  const dayOneRecord = evaluateStreak(1, 1, true);
  assert.equal(dayOneRecord.isNewRecord, true);
  assert.equal(dayOneRecord.showBestBadge, false);
  assert.equal(dayOneRecord.noteText, "First streak record set! Come back tomorrow to make it 2.");

  const multiDayRecord = evaluateStreak(5, 5, true);
  assert.equal(multiDayRecord.isNewRecord, true);
  assert.equal(multiDayRecord.showBestBadge, false);
  assert.equal(multiDayRecord.noteText, "Your best streak yet. Come back tomorrow to keep it going.");
});

test("does not trigger record animation when not studied today or below all-time best", () => {
  const notStudiedYet = evaluateStreak(4, 4, false);
  assert.equal(notStudiedYet.isNewRecord, false);
  assert.equal(notStudiedYet.noteText, "Study today to make it 5.");

  const belowBest = evaluateStreak(2, 6, true);
  assert.equal(belowBest.isNewRecord, false);
  assert.equal(belowBest.showBestBadge, true);
  assert.equal(belowBest.noteText, "Done for today. Come back tomorrow to keep it going.");
});
