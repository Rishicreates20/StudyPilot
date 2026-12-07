# StudyPilot
<img width="2560" height="1280" alt="social-preview" src="https://github.com/user-attachments/assets/466dc3bf-bd7b-4754-bf65-5c587fbeef96" />

**An AI learning coach that turns a goal into a day-by-day plan you'll actually finish.** You tell it what you want to
learn (a topic, an exam or a certification) and how many minutes you have each day, or you give it your own study
material. StudyPilot builds a personal roadmap, teaches each topic with short structured lessons, checks your
understanding with quizzes, finds weak spots, brings flashcards back right before you forget them, and adapts what to
study next.

## What it does

- **Roadmaps:** modules with one topic a day, sized to your daily minutes. You can regenerate or version them.
- **Lessons at three depths** (Simpler, Standard, Deep dive), with objectives, worked examples, common mistakes, a
  focus timer, an AI tutor and matched YouTube video lessons.
- **Quizzes graded on the server**, with mastery bands (Mastered, Competent, Developing) and a celebration when a
  topic is mastered. Missed questions go into Review.
- **Spaced-repetition flashcards** (FSRS-5 or SM-2) rated Again, Hard, Good or Easy.
- **Your own material:** notes, documents, links and assignments in the Vault. You can ask questions about your
  notes (hybrid RAG).
- **Habits:** streaks, study reminders in the app and by email, and a shareable progress card.
- **English, हिन्दी and ଓଡ଼ିଆ**, light and dark themes, and a preview mode that needs no account.
- **Fair-use limits** on AI generations and video searches for each learner, plus optional Sentry error tracking.

## Stack

| Part | Tech |
|---|---|
| Web app and website (`apps/web`) | Next.js 15 (App Router), React 19, TypeScript, Tailwind 4 mapped onto the design tokens, TanStack Query, typed `openapi-fetch` client |
| API (`apps/api`) | FastAPI modular monolith plus a background worker, Postgres with pgvector |
| Auth, database and storage | Supabase |
| AI | Google Gemini (OpenAI supported) |
| Video lessons | YouTube Data API, with a curated catalogue as the fallback |
| Hosting | Vercel (`studypilot-web`, `studypilot-api`) |

## Repository

```
apps/web                    Next.js app: the phone-first study app plus the marketing site (README inside)
apps/api                    FastAPI backend and worker (README inside)
studypilot-design-system    the design system: brand rules, tokens, fonts, component previews, reference bundle
docs/                       screenshots
```

The UI comes only from **`studypilot-design-system/`**, a tactile study desk: graph-paper canvas, sage panels,
cobalt actions and 2D sticker art. Its components are ported to typed React in `apps/web/src/design-system`
(`core/` everywhere, `app/` phone-only, `web/` website-only). Start with its
[README](studypilot-design-system/README.md).

## Run it locally

```bash
# API: Postgres + Redis + API + worker, with fake AI and local storage by default
cd apps/api && cp .env.example .env && docker compose up --build

# Web
cd apps/web && cp .env.example .env.local && npm install && npm run dev   # http://localhost:3000
```

Set `NEXT_PUBLIC_DEMO_MODE=1` in `apps/web` to run the web app with an in-browser sample API and no backend.

Before launch, set `NEXT_PUBLIC_PRELAUNCH=1` on the web app and `INVITE_ONLY=true` on the API: visitors join the
early-access list instead of signing up, and only invited testers can use the app. See
[apps/api/README.md](apps/api/README.md#pre-launch-early-access-and-invite-only-mode).

## Fonts and licences

Noto fonts are under the SIL OFL. The display font **Moubaru Bold** is a demo font licensed for personal use only.
StudyPilot needs a commercial licence from its author before it earns money. See
[studypilot-design-system/fonts](studypilot-design-system/fonts/README.md).

---

Created with ♥ by [rishicreates26](https://rishicreates20.github.io/portfolio)
