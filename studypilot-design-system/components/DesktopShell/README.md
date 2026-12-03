**Desktop app only (signed in, ≥1024px).** The full-screen study layout that replaces the phone `PortalFrame` on laptops: a left sidebar (`SideNav`, `sidebar-width` 264px), the main reading area, and an optional right rail (`rail-width` 340px) for comments and suggestions. The rail hides under 1280px; **focus mode** collapses both side columns so the lesson fills the screen.

- Pass `sidebar`, `rail` and the page as `children`. `children` and `rail` may be functions receiving `{ focus, setFocus }`, so a `ReaderToolbar` can toggle focus mode.
- Use it for Today, Roadmap, Review, Library, Notifications, Profile and — above all — the lesson reader. Below 1024px render the phone screens (`PortalFrame` + `TopBar` + `MobileNav`) instead; never show the 440px phone frame on a desktop screen.
- Main column scrolls on its own; sidebar and rail stay put.
