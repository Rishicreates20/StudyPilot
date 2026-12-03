Wide 2D sticker scenes (480×320) for the big moments, drawn in the same style as `Illustration` — 3px `art-line` outlines, offset shadow, fixed `art-*` fills — and built around StudyPilot's story: a paper plane taking off from a study desk.

| `name` | Scene | Use on |
|---|---|---|
| `home` | Sunny desk: open book, mug, book stack, the plane taking off along a dashed route, clouds drifting | Website homepage hero, app Welcome screen |
| `signin` | Laptop showing the StudyPilot sign-in, a check badge, the plane flying out of the screen, plant and mug | Website sign-in / sign-up, app sign-in |
| `signout` | Night desk: crescent moon, twinkling stars, desk lamp, the plane landed on the book stack | Website and app "signed out" screens |

- Same art on web and phone: on the website it sits in a sage panel beside the copy; on the phone it fills the top of the screen. It scales to its container (`fluid`, default) — give it at least 280px of width.
- Animated by default (plane flies, clouds drift, steam rises, sun pulses, stars twinkle); `animated={false}` freezes it. All motion stops under reduced motion.
- Decorative unless you pass `label`.
- **Always on the art stage:** put a Scene inside `.sp-stage` (or a container with `background: var(--art-stage)`) — a light sage panel in both themes, so the dark sticker outlines never vanish in dark mode. Keep words that sit on the stage in `art-line`; put titles and buttons outside it on `canvas`.
