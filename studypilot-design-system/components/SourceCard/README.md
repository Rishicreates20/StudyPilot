One study source in a list — notes, a quiz, a video, a link or an assignment — with a tinted sticker-art thumbnail, its kind, title, detail and status.

## Types and their placeholders
| `type` | Thumbnail | Kind label | Typical `meta` / `detail` | Statuses |
|---|---|---|---|---|
| `note` | notebook on sage | Notes | "PDF · 3 pages", "Pasted text" | `processing` → `ready` / `failed` |
| `quiz` | quiz sheet on lilac | Quiz | "3 questions", "Last score 67%" | `new`, or a `MasteryBadge` in `action` |
| `video` | screen on cobalt tint (+ `duration`) | Video | "youtube.com" | `ready`, `failed` |
| `link` | chain on amber tint | Link | the domain, "khanacademy.org" | `ready`, `failed` |
| `assignment` | clipboard on coral | Assignment | "Algebra" · "Due Fri 6 Dec" | `due`, `overdue`, `done` |

## Use
- Stack cards with 12px gaps in the Library. The whole card is the tap target when you pass `href` or `onClick`; keep `action` to one small button or badge.
- `placeholder` renders the same card with skeleton lines in place of text — use it while a source is being added or the list is loading, so nothing shifts when it arrives.
- Status words are honest: "Reading…" only while the file is really being processed, "Couldn't read" with a retry action when it fails. Override with `statusLabel` ("Due Fri").
- Titles are the learner's own words: set in the sans face, never uppercased, clamped to two lines.
