A sunken, centred panel with sticker art, a display title, one sentence and the next action — the placeholder for every empty list.

## Built-in placeholders (`kind`)
Pass `kind` and the art, title, sentence and button come with it; override any of them with `title`, `description`, `illustration`, `actionLabel` or `action`, and wire `onAction`.

| `kind` | Art | Title | Sentence | Action |
|---|---|---|---|---|
| `notes` | notebook | No notes yet | Save your class notes here — upload a file or paste the text. | Add notes |
| `quizzes` | quiz | No quizzes yet | Finish a lesson to unlock its quiz: three questions, about two minutes. | Continue lesson (sun) |
| `sources` | video | No videos or links yet | Save a video lesson or an article you want to study from, so it's here when you need it. | Add a link |
| `assignments` | assignment | No assignments yet | Add homework or a worksheet with its due date, so you can see what's coming up. | Upload assignment |

`StudyPilot.EmptyState.kinds` holds the same copy for your own screens.

## Use
- One empty state per list, in place of the list. Title names the state; the sentence says why and what happens next; one button.
- Other empty lists (no cards due, no goals): pass `title`, `description`, `illustration` (or `icon` for the starburst) and `action` yourself.
- The art floats and plays its loop; `animated={false}` keeps it still (use when two empty states share a screen).
