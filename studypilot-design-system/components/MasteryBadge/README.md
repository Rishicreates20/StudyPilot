A `Badge` that maps a quiz score to its mastery band: Mastered ≥85, Competent 70–84, Developing 1–69, Not assessed 0 or none.

- Pass `score` (0–100); the band word and percentage are both shown so colour is never the only signal.
- `StudyPilot.masteryBand(score)` returns the band id for your own fills (bars, ring tones).
- With today's 3-question quizzes only 0, 33, 67 and 100% occur, so Competent appears once quizzes grow past three questions.
