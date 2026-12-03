# Logos

- `studypilot-mark.svg` — the app icon and favicon: a paper plane on a rounded 32×32 tile (rx 9). Fixed light-theme inks: tile `#3f46a8`, plane `#fdfcf9`, crease in the tile colour. Use it only where CSS can't reach (favicons, PWA icons, social cards, docs).
- In the UI render the `Logo` component instead: it draws the same paths with the tile in `primary` and the plane in `on-primary`, so it follows the theme and the cobalt accent.
- The lockup is the mark plus the wordmark "StudyPilot" set live in Moubaru, uppercase, 10px gap. There is no wordmark image file.
- Keep at least 8px clear space around the mark; never recolour the plane, stretch the tile, or place the lockup on a `primary` fill.
