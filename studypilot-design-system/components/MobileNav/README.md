The 4-tab bottom bar: Today, Roadmap, Review, Vault. 64px plus the safe-area inset, frosted `surface`, the active tab in a cobalt pill.

- Fixed to the bottom of `PortalFrame`; hide it in the quiz and the lesson reader to keep focus.
- Pass `items` with `href` for real links; the current one gets `aria-current="page"`. In the app animate the pill with motion's `layoutId`.
- Four destinations only — anything else lives in a sheet or the Vault.
