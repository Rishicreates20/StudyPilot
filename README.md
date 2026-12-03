<div align="center">

<img src="apps/web/public/studypilot-mark.svg" width="72" height="72" alt="StudyPilot logo">

# StudyPilot

**An AI learning coach that turns a goal into a day-by-day plan you'll actually finish.**

[![Live app](https://img.shields.io/badge/live-studypilot--web-2563eb?style=for-the-badge&logo=vercel&logoColor=white)](https://studypilot-web-ten.vercel.app)

[![web](https://github.com/Rishicreates20/StudyPilot/actions/workflows/web.yml/badge.svg)](https://github.com/Rishicreates20/StudyPilot/actions/workflows/web.yml)
[![api](https://github.com/Rishicreates20/StudyPilot/actions/workflows/api.yml/badge.svg)](https://github.com/Rishicreates20/StudyPilot/actions/workflows/api.yml)
![Next.js 15](https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind-4-06b6d4?logo=tailwindcss&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Python_3.12-009688?logo=fastapi&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-auth_%2B_Postgres-3ecf8e?logo=supabase&logoColor=white)
![Gemini](https://img.shields.io/badge/AI-Gemini-8e75b2?logo=googlegemini&logoColor=white)

[Live app](https://studypilot-web-ten.vercel.app) ·
[How it works](#how-it-works) ·
[Screenshots](#screenshots) ·
[Architecture](#architecture) ·
[Run it locally](#run-it-locally) ·
[Design system](studypilot-design-system/README.md)

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/web/home-dark.png">
  <img src="docs/screenshots/web/home-light.png" width="900" alt="The StudyPilot homepage: 'Study with a plan you'll finish' next to a sticker illustration of a paper plane, books and a sun">
</picture>

</div>

## What is StudyPilot?

You tell StudyPilot what you want to learn (a topic, an exam or a certification) and how many minutes you have each
day, or you give it your own study material. It builds a personal roadmap, teaches each topic with short structured
lessons, checks your understanding with quizzes, finds weak spots, brings flashcards back right before you forget them,
and adapts what to study next.

It's phone-first, works in the browser on any device, and speaks **English, हिन्दी and ଓଡ଼ିଆ**.

## Features

| | Feature | What you get |
|---|---|---|
| 🗺️ | **Roadmaps** | Modules with one topic a day, sized to your daily minutes. Regenerate a plan any time; earlier versions are kept. |
| 📖 | **Lessons at three depths** | Simpler, Standard or Deep dive, with objectives, worked examples, common mistakes, a focus timer, an AI tutor and matched YouTube videos. |
| ✅ | **Quizzes graded on the server** | Mastery bands (Mastered, Competent, Developing) and a celebration when a topic is mastered. Missed questions go into Review. |
| 🃏 | **Spaced-repetition flashcards** | FSRS-5 or SM-2, rated Again, Hard, Good or Easy, so cards come back right before you'd forget them. |
| 🗂️ | **Your own material** | Notes, documents, links and assignments in the Vault. Ask questions about your notes with hybrid RAG search. |
| 🔥 | **Habits that stick** | Streaks, study reminders in the app and by email, and a shareable progress card. |
| 🌗 | **Made for everyone** | Light and dark themes, three languages, reduced-motion support and a preview mode that needs no account. |
| 🛡️ | **Fair and observable** | Fair-use limits on AI generations and video searches per learner, plus optional Sentry error tracking. |

## How it works

```mermaid
flowchart LR
    A([🎯 Set a goal<br/>topic, exam or your notes]) --> B[🗺️ Roadmap<br/>one topic a day]
    B --> C[📖 Lesson<br/>Simpler · Standard · Deep dive]
    C --> D{✅ Quiz}
    D -- Mastered --> E[🎉 Celebrate<br/>next topic unlocks]
    D -- Missed questions --> F[🃏 Review<br/>spaced-repetition cards]
    F --> C
    E --> G[🔥 Streak and reminders]
    G --> B
```

1. **Set a goal.** Pick a subject, an exam or a skill, your starting level, your language and your daily minutes.
2. **Get a roadmap.** StudyPilot plans modules with one topic per day that fits your time.
3. **Learn.** Each lesson comes at the depth you choose, with examples, a tutor to ask and short videos.
4. **Prove it.** A quick quiz, graded on the server, sets your mastery for the topic.
5. **Remember it.** Anything you miss becomes a flashcard that returns on a forgetting-curve schedule.
6. **Keep going.** Streaks and reminders bring you back tomorrow, and the plan adapts to what you've mastered.

## Screenshots

<sub>Taken from the demo build with sample content (`NEXT_PUBLIC_DEMO_MODE=1`), so the lesson and quiz text is placeholder copy.</sub>

### The study app (phone)

Today · Roadmap · Lesson · Quiz · Vault

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/app-strip-dark.png">
  <img src="docs/screenshots/app-strip-light.png" alt="Five phone screens: Today with the next lesson, the roadmap path, a lesson, a quiz question and the Vault">
</picture>

<details>
<summary><b>Light and dark, side by side</b></summary>
<br>

| | Light | Dark |
|---|---|---|
| Today | <img src="docs/screenshots/app/today-light.png" width="240" alt="Today, light"> | <img src="docs/screenshots/app/today-dark.png" width="240" alt="Today, dark"> |
| Roadmap | <img src="docs/screenshots/app/roadmap-light.png" width="240" alt="Roadmap, light"> | <img src="docs/screenshots/app/roadmap-dark.png" width="240" alt="Roadmap, dark"> |
| Lesson | <img src="docs/screenshots/app/lesson-light.png" width="240" alt="Lesson, light"> | <img src="docs/screenshots/app/lesson-dark.png" width="240" alt="Lesson, dark"> |
| Quiz | <img src="docs/screenshots/app/quiz-light.png" width="240" alt="Quiz, light"> | <img src="docs/screenshots/app/quiz-dark.png" width="240" alt="Quiz, dark"> |
| Review | <img src="docs/screenshots/app/review-light.png" width="240" alt="Review, light"> | <img src="docs/screenshots/app/review-dark.png" width="240" alt="Review, dark"> |
| Vault | <img src="docs/screenshots/app/vault-light.png" width="240" alt="Vault, light"> | <img src="docs/screenshots/app/vault-dark.png" width="240" alt="Vault, dark"> |
| Notifications | <img src="docs/screenshots/app/notifications-light.png" width="240" alt="Notifications, light"> | <img src="docs/screenshots/app/notifications-dark.png" width="240" alt="Notifications, dark"> |
| Profile | <img src="docs/screenshots/app/profile-light.png" width="240" alt="Profile, light"> | <img src="docs/screenshots/app/profile-dark.png" width="240" alt="Profile, dark"> |

</details>

### The website (desktop)

| Sign in | Signed out |
|---|---|
| <img src="docs/screenshots/web/login-light.png" alt="Website sign-in page with the sign-in scene"> | <img src="docs/screenshots/web/logged-out-dark.png" alt="Website signed-out page in dark mode"> |

<details>
<summary><b>The whole homepage</b></summary>
<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/web/home-full-dark.png">
  <img src="docs/screenshots/web/home-full-light.png" width="800" alt="The full StudyPilot homepage">
</picture>

</details>

## Architecture

```mermaid
flowchart LR
    subgraph Client["📱 Browser (phone or laptop)"]
        W["Next.js 15 web app<br/>study app + website<br/>React 19 · Tailwind 4"]
    end
    subgraph Vercel["▲ Vercel"]
        API["FastAPI API<br/>modular monolith<br/>(jobs run inline here)"]
    end
    WK["Background worker<br/>(Docker / self-hosted)"]
    GH["⏰ GitHub Actions<br/>hourly reminders"]
    subgraph Supabase["🟢 Supabase"]
        AUTH[(Auth)]
        DB[("Postgres + pgvector")]
        ST[(Storage<br/>documents · exports)]
    end
    AI["✨ Google Gemini<br/>(OpenAI supported)"]
    YT["▶️ YouTube Data API<br/>+ curated fallback"]

    W -- "sign in" --> AUTH
    W -- "typed openapi-fetch<br/>JWT" --> API
    API --> DB
    API --> ST
    API -. "jobs" .-> WK
    WK --> AI
    GH -- "cron" --> API
    API --> YT
    API --> AI
```

| Part | Tech |
|---|---|
| Web app and website (`apps/web`) | Next.js 15 (App Router), React 19, TypeScript, Tailwind 4 mapped onto the design tokens, TanStack Query, typed `openapi-fetch` client |
| API (`apps/api`) | FastAPI modular monolith plus a background worker (on Vercel, jobs run inline), Postgres with pgvector |
| Reminders | An hourly GitHub Actions run calls the API, which emails learners whose reminder time has passed |
| Auth, database and storage | Supabase |
| AI | Google Gemini (OpenAI supported) |
| Video lessons | YouTube Data API, with a curated catalogue as the fallback |
| Hosting | Vercel (`studypilot-web`, `studypilot-api`) |

The API is split into modules: goals, roadmaps, lessons, assessments, mastery, flashcards, documents, rag, resources,
engagement, notifications, analytics, exports and profiles. The web client's types are generated from
`apps/api/openapi.json`, so the two sides can't drift apart.

## Repository

```
apps/web                    Next.js app: the phone-first study app plus the marketing site (README inside)
apps/api                    FastAPI backend and worker (README inside)
studypilot-design-system    the design system: brand rules, tokens, fonts, component previews, reference bundle
docs/screenshots            the images in this README
```

## Design system

The UI comes only from **[`studypilot-design-system/`](studypilot-design-system/README.md)**, a tactile study desk:
graph-paper canvas, sage panels, cobalt actions and 2D sticker art. Its components are ported to typed React in
`apps/web/src/design-system`:

- `core/` is used everywhere (buttons, panels, roadmap, flashcards, mastery badges and more),
- `app/` is phone-only (top bar, bottom nav, sheets),
- `web/` is website-only (nav, hero, feature grid, footer).

Every Tailwind colour, radius, spacing, font and shadow points at a design token, so `bg-primary` or `rounded-2xl`
follow the theme in light and dark.

## Run it locally

```bash
# API: Postgres + Redis + API + worker, with fake AI and local storage by default
cd apps/api && cp .env.example .env && docker compose up --build      # http://localhost:8000/docs

# Web
cd apps/web && cp .env.example .env.local && npm install && npm run dev   # http://localhost:3000
```

> [!TIP]
> Set `NEXT_PUBLIC_DEMO_MODE=1` in `apps/web` to run the web app with an in-browser sample API and no backend. Any
> email and password signs you in.

Checks: `npm run typecheck`, `npm run lint`, `npm test` and `npm run build` in `apps/web`; `pytest` in `apps/api`.

## Fonts and licences

Noto fonts are under the SIL OFL. The display font **Moubaru Bold** is a demo font licensed for personal use only.
StudyPilot needs a commercial licence from its author before it earns money. See
[studypilot-design-system/fonts](studypilot-design-system/fonts/README.md).

---

<div align="center">

Created with ♥ by [rishicreates26](https://rishicreates20.github.io/portfolio)

</div>
