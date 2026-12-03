Counts a number up from 0 on mount (900ms, ease-out) — for the home screen's stats and the quiz score reveal.

- Pass `value` and optional `prefix` / `suffix` ("%", " days") and `decimals`. Set it inside a display-face element; digits are tabular so the width holds steady.
- The accessible name is the final value; screen readers never hear the ticking. Under reduced motion it shows the final value at once.
- Use on two or three headline numbers per screen, not in tables.
