A selectable pill for quick picks — goals, topics, filters. Selected chips fill with `sun`.

- Lay several out in `.sp-chips` (an auto-fill grid, 8px gaps) inside a `Panel`; each chip is a toggle button with `aria-pressed`.
- Give each an `icon` when the set is scanned visually (goal types); leave it off for plain filters.
- Single-select or multi-select is the consumer's state; say which in the panel description.
