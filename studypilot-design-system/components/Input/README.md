A 44px pill text field outlined in `border-strong`, with label, hint and error slots wired for screen readers.

- Always give a visible `label` (bold 14px above the field); placeholders are examples, not labels.
- `icon` for search and email fields. Text is 16px below 768px so iOS doesn't zoom.
- `error` replaces the hint, turns the outline `danger` and sets `aria-invalid`; say what to do: "Enter an email like name@school.in".
- `multiline` renders a resizable textarea (5 rows, 16px radius) for pasted notes.

## Placeholder text
Placeholders show the shape of a good answer, start with "e.g." when they're an example, and never repeat the label:
| Field | Label | Placeholder | Hint |
|---|---|---|---|
| Notes title | Title | e.g. Chapter 4 — Index laws | — |
| Notes body (`multiline`) | Your notes | Paste your class notes here… | Plain text or Markdown |
| Video or link | Link | https://youtube.com/watch?v=… | YouTube, Khan Academy or any article |
| Assignment title | Assignment | e.g. Algebra worksheet 3 | — |
| Due date | Due | (date picker) | Shows what's due first |
| Library search | — (icon `search`, `aria-label`) | Search notes, quizzes and links | — |

