# StudyPilot web

The learner-facing app: a Next.js (App Router) client for the FastAPI backend in `apps/api`, built only from the
StudyPilot design system.

## Quick start

```bash
cd apps/web
cp .env.example .env.local        # Supabase URL + anon key, and the API base URL
npm install
npm run dev                       # http://localhost:3000
```

Run the API alongside it (see `apps/api/README.md`) and make sure its `CORS_ORIGINS` includes this app's origin.

| Variable | What it is |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL. Used only for sign-in. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon (public) key. Never put the service-role key in this app. |
| `NEXT_PUBLIC_API_BASE_URL` | The FastAPI backend, e.g. `http://localhost:8000`. |

In Supabase (Authentication settings), enable the Email and Google providers, add
`http://localhost:3000/auth/callback` and `/reset-password` (and your production equivalents) to the redirect URLs,
and turn on **anonymous sign-ins** if you want "Try the demo first" to work.

## Scripts

| Command | Does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run lint` · `typecheck` · `test` | ESLint, `tsc`, Vitest unit tests |
| `npm run gen:api` | Regenerates `src/lib/api/schema.d.ts` from `../api/openapi.json`. Run it after the API changes. |

## How it fits together

```
src/
  app/                    routes: sign-in, auth/callback, reset-password, and (app)/ for signed-in screens
    (app)/today           Today hub (TodayScreen pattern)
    (app)/onboarding      three-step wizard; ?new=1 adds another goal
    (app)/roadmap         goal roadmap, versions, regenerate, goal settings, export
    (app)/learn/[topicId] lesson reader: depth modes, focus timer, tutor, videos, flashcards, quiz
    (app)/quiz/[id]       quiz player and results (server-graded)
    (app)/review          flashcard due queue with the scheduler's intervals
    (app)/vault           library of notes, links, assignments and quizzes; add source; ask your notes
    (app)/profile         profile, appearance, preferences, data export, account
    (app)/notifications   reminders and notification centre
    welcome, sign-in,     app-only screens outside the gate: AppWelcome (first visit), AuthScreen, AppSignOut
      signed-out
    (web)/                the website: / (WebHomePage), /login (WebSignIn), /logged-out (WebSignOut)
  components/ds.ts        re-exports the design system (the only UI primitives screens use)
  components/web/         website chrome (WebNav + WebFooter); never used inside the app frame
  components/shell/       portal frame, nav, auth gate, loading/error states, sheet
  features/               pieces shared by several screens (ask sheet, add-source sheet, export button)
  lib/api/                typed openapi-fetch client, error envelope, React Query hooks
  design-system/          typed React ports of ../../studypilot-design-system: core/ (everywhere), app/ (phone-only),
                          web/ (website-only), tokens.css, components.css (the sp- classes), types.ts
```

- **Auth.** Supabase Auth in the browser (email + password, Google, password reset, anonymous preview). Every API
  call sends `Authorization: Bearer <access token>`; the API verifies it and derives the user from it.
- **Data.** All learning data goes through the API. Nothing is kept in `localStorage` except the theme and language.
- **Long work** (roadmaps, document reading, exports) returns a job; the UI polls `/jobs/{id}` and shows progress.
- **AI writes** (lessons, quizzes, quiz submission) send an `Idempotency-Key`, so a double tap doesn't create two.
- **Errors** are read from the API's error envelope and shown as the API's message.

## Limits and error tracking

The API caps AI generations and live video searches per learner (see `apps/api/README.md`). The app shows what's
left today on the Profile screen, shows a used-up daily allowance as a calm notice with no retry button, never
auto-retries a 429, and explains when video results come from the saved catalogue.

Error tracking is off until `NEXT_PUBLIC_SENTRY_DSN` is set (never in the demo build). The Sentry SDK is then loaded
lazily, and reports crashes, app bugs and API 5xx errors with the learner's id only: no email, tokens or request
bodies. Source maps are not uploaded, so stack traces show minified names.

## Design system, Tailwind and fonts

`studypilot-design-system/` at the repo root is the source of truth (README, tokens, previews, reference bundle).
`src/design-system/` holds its components as typed React 19 files with the same names, props and `sp-` classes, using
`lucide-react` for icons; the Illustration and Scene SVG markup is copied verbatim into `art.ts`. `tokens.css` and
`components.css` are copies of the package's `tokens.css` and `components/bundle.css` (font URLs point at `/fonts`);
re-copy them when the package changes.

Tailwind 4 runs through PostCSS (`src/app/globals.css`) without preflight, so it never resets the `sp-` styles. Its
`@theme` maps only design tokens: `bg-primary`, `text-ink-muted`, `bg-panel-sage`, `rounded-2xl`, `shadow-float`,
`p-4` (= `space-4`), `font-display` and `type-*` text styles. Tailwind's default palette is removed, so a raw colour
class won't compile. Dark mode follows `data-theme` on `<html>`, set before first paint by the inline script in
`src/app/layout.tsx` (`THEME_BOOT_SCRIPT`).

The display font **Moubaru Bold** is a demo font under the 1001Fonts Free For Personal Use licence and may not be
redistributed, so it is **not committed** (this repo is public): it's gitignored at `public/fonts/Moubaru-Bold.ttf`.
Copy it there from the design-system zip to see it locally; everywhere else headings fall back to Noto Sans. Get a
commercial licence from its author before shipping it or before StudyPilot earns money.
