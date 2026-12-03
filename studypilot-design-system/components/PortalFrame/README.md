The app shell container: edge-to-edge below 640px, and a centred 440px phone-shaped frame (32px radius, `shadow-frame`) on larger screens.

- Put `TopBar`, the scrolling screen and `MobileNav` inside; give it `height="100dvh"` in the app. `framed={false}` keeps it full-bleed at every width.
- Place it on a `sp-grid` canvas or a `panel-sage-strong` slab, never on `primary`.
- **Not for desktop.** From 1024px up, signed-in screens use `DesktopShell` (sidebar, full-width content, rail) instead. The framed 440px look is only for previews and tablets between 640 and 1023px.
