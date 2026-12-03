Circular progress for mastery scores, the daily goal and the quiz score reveal.

- 72px beside a `ProgressBar` in cards; 160px+ on the score-reveal screen.
- `tone="auto"` colours the stroke by mastery band; the default is `primary`.
- The centre shows the percentage in the display face; add `sublabel` ("of daily goal") for context.

- The ring sweeps in from empty on mount (500ms, `ease-out`) and on every value change; `animateOnMount={false}` draws it full at once.
