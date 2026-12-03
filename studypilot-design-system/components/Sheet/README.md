The touch bottom sheet (24px top corners, grab handle, display title) for goal creation, key-term definitions, quiz feedback and "Add source".

- In the app, build it on `vaul` for drag-to-dismiss; this component is the visual shell and works standalone (Escape and the scrim close it).
- `inline` renders it without the fixed overlay — for previews and for embedding at the bottom of a portal frame.
- Put the primary action in `footer`, right-aligned, with Cancel on the left.
