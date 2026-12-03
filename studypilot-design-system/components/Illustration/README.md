StudyPilot's 2D sticker art: seventeen original flat illustrations with a chunky `art-line` outline and offset shadow, filled from the fixed `art-*` palette so they look identical in both themes.

## The set
`book`, `clock`, `cards`, `plane`, `trophy`, `bulb`, `target`, `notebook`, `quiz`, `video`, `link`, `assignment`, `heart`, `bell`, `phone` (objects) and `student`, `mentor` (avatars on a sun or lilac disc). `Illustration.names` lists them.

## Use
- **Where:** the home hero, stat tiles, list rows, empty states, onboarding and celebration screens. Not in buttons, nav, badges or dense lists — those keep `Icon`.
- **Size:** 48px in rows, 56–72px in stat tiles, 96–160px in heroes and empty states. The outline and shadow scale with `size`.
- **Motion:** `animated` plays the art's own small loop (clock hands turn, plane flies with a dashed trail, cards tilt, bulb rays glow, trophy star twinkles, arrow thunks into the target, pencil scribbles, video and quiz badges pulse, chain links nudge, the assignment's due tag pulses, the heart beats, the bell rings, the phone's add badge pulses, avatars blink). `float` adds a slow 5s bob. Animate one or two pieces per screen — the hero and at most one more. Everything stops under reduced motion.
- **Study sources:** `notebook` = notes, `quiz` = quizzes, `video` = videos, `link` = links, `assignment` = assignments — the same pairing in `SourceCard` thumbnails and `EmptyState` placeholders. Keep it.
- **Meaning:** decorative by default; pass `label` when the art stands in for words.
- `background={false}` drops the avatar's disc (and does nothing to objects).
- Draw new pieces to the same rules: 120×120 box, 3px `art-line` strokes, round joins, at most four `art-*` fills, no gradients or text.
- For full-width moments (homepage, sign-in, signed out) use `Scene`, which composes these pieces into a 480×320 desk scene.
