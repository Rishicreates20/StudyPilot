The pill-shaped action control: cobalt `primary`, sun-yellow `sun` for resuming, outlined `secondary`, `ghost` and `danger`, in three heights (36 / 44 / 52px).

## Use
- One `primary` per screen — the action the learner came for ("Continue", "Get access", "Invite"). On phones make it `size="lg"` and `fullWidth`, in the bottom 40% of the screen.
- `sun` is reserved for **resuming study**: "Continue lesson", "Resume reading". It reads as a warm, lower-stakes nudge next to a cobalt primary.
- `secondary` (white with a `border-strong` outline) pairs with a primary: "Back", "Cancel", "Practice again". Put it on the left, the primary on the right.
- `ghost` for tertiary actions inside cards; `danger` for destructive confirms only.
- Labels are sentence-case verbs naming the result. Arrows: `iconEnd="chevron-right"` on forward steps, `icon="chevron-left"` on Back.
- `loading` swaps the leading icon for a spinner and disables the button; keep the label, ending in an ellipsis ("Generating…").

## Consumer provides
`children` (label), `onClick` or `href`, optional `icon` / `iconEnd` (an `Icon` name).
