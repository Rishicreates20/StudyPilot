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
| `npm run sync:ds` | Rebuilds `src/design-system/` from `design-system-src/` (the design-system zip). |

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
  components/ds.ts        the design-system components (the only UI primitives screens use)
  components/shell/       portal frame, nav, auth gate, loading/error states, sheet
  features/               pieces shared by several screens (ask sheet, add-source sheet, export button)
  lib/api/                typed openapi-fetch client, error envelope, React Query hooks
  design-system/          generated from design-system-src/; do not edit
```

- **Auth.** Supabase Auth in the browser (email + password, Google, password reset, anonymous preview). Every API
  call sends `Authorization: Bearer <access token>`; the API verifies it and derives the user from it.
- **Data.** All learning data goes through the API. Nothing is kept in `localStorage` except the theme and language.
- **Long work** (roadmaps, document reading, exports) returns a job; the UI polls `/jobs/{id}` and shows progress.
- **AI writes** (lessons, quizzes, quiz submission) send an `Idempotency-Key`, so a double tap doesn't create two.
- **Errors** are read from the API's error envelope and shown as the API's message.

## Design system and fonts

`design-system-src/` is the StudyPilot design-system package. `scripts/sync-design-system.mjs` turns its
`bundle.js` (which expects `window.React`) into an ES module, so components render on the server and the client.

The display font **Moubaru Bold** is licensed for personal use only and may not be redistributed, so it is not in this
repository (`public/fonts/Moubaru-Bold.ttf` is git-ignored). Without it, headings fall back to Noto Sans Bold. Drop a
licensed copy at that path to use it locally, and get a commercial licence (or pick another display font) before
StudyPilot earns money.
