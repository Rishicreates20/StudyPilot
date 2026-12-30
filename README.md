<div align="center">

<img src="docs/brand/logo.svg" width="72" height="72" alt="StudyPilot logo" />

# StudyPilot
<img width="2560" height="1280" alt="social-preview" src="https://github.com/user-attachments/assets/466dc3bf-bd7b-4754-bf65-5c587fbeef96" />

**An AI learning coach that turns a goal into a day-by-day plan you'll actually finish.**

Tell it what you want to learn and how many minutes you have each day. StudyPilot builds a roadmap, teaches each topic
with short lessons, checks you with quizzes, and brings flashcards back right before you forget them.

[**Try it live →**](https://studypilot-web-ten.vercel.app) &nbsp;·&nbsp;
[Features](#features) &nbsp;·&nbsp;
[Screenshots](#screenshots) &nbsp;·&nbsp;
[Tech stack](#tech-stack) &nbsp;·&nbsp;
[Run it locally](#run-it-locally)

[![Live demo](https://img.shields.io/badge/live-studypilot--web--ten.vercel.app-2563eb?style=flat-square&logo=vercel&logoColor=white)](https://studypilot-web-ten.vercel.app)
![Next.js 15](https://img.shields.io/badge/Next.js-15-111827?style=flat-square&logo=nextdotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-111827?style=flat-square&logo=react&logoColor=61dafb)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Python-009688?style=flat-square&logo=fastapi&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20pgvector-3ecf8e?style=flat-square&logo=supabase&logoColor=white)
![Gemini](https://img.shields.io/badge/AI-Gemini-8e75b2?style=flat-square&logo=googlegemini&logoColor=white)

<br />

<a href="https://studypilot-web-ten.vercel.app">
  <img src="docs/screenshots/web/home-light.png" width="860" alt="StudyPilot home page: Study with a plan you'll finish" />
</a>

</div>

## Why StudyPilot

Most people don't quit learning because the material is hard. They quit because they don't know what to do today.
StudyPilot answers that one question every day: here is your next lesson, here is a quick quiz, here are the cards you
are about to forget. It works in the browser on your phone and your laptop, in English, हिन्दी and ଓଡ଼ିଆ.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/app-strip-dark.png" />
  <img src="docs/screenshots/app-strip-light.png" alt="The phone app: Today, Roadmap, Lesson, Quiz and Vault screens" />
</picture>

## Features

| | |
|---|---|
| 🗺️ **Personal roadmaps** | Modules with one topic a day, sized to your daily minutes. Regenerate them any time; earlier versions are kept. |
| 📖 **Lessons at three depths** | Simpler, Standard or Deep dive, with objectives, worked examples, common mistakes, a focus timer and an AI tutor. |
| ▶️ **Matched video lessons** | YouTube lessons picked for each topic, playlists you can follow, and a low-data mode for slow connections. |
| ✅ **Quizzes graded on the server** | Mastery bands (Mastered, Competent, Developing), a celebration when a topic is mastered, and missed questions sent to Review. |
| 🧠 **Spaced repetition** | Flashcards scheduled with FSRS-5 or SM-2, rated Again, Hard, Good or Easy. |
| 📂 **Your own material** | Upload notes, PDFs (scanned ones too, with OCR), links and assignments to the Vault, then ask questions about them (hybrid RAG) or build plans and quizzes from them. |
| 📋 **Syllabus mapping** | Paste an exam syllabus and see which parts your roadmap already covers. |
| 👥 **Study groups** | Learn with friends on a shared roadmap. |
| 💻 **Coding practice** | For learners whose profile is about computer science (CSE, IT, AI and other coding courses): 13 placement-style problems in Python, C++ and C, judged on hidden tests inside a sandbox by the [Code+ judge](https://github.com/Rishicreates20/Runbox_22026/tree/main/judge). Not launched yet: hidden until `PRACTICE_ENABLED` is on. |
| 📅 **Today's plan** | Add one or more lessons to today with “+”; StudyPilot learns your pace and suggests the right amount tomorrow. |
| 🔥 **Habits that stick** | Streaks, study reminders in the app and by email, and a shareable progress card. |
| 🖥️ **Desktop reader** | A wide lesson reader with an outline, notes beside the lesson and a distraction-free focus mode. |
| 🌗 **Made for everyone** | Light and dark themes, three languages, and a demo mode that needs no account. |

## Screenshots

<table>
  <tr>
    <td align="center" width="25%"><img src="docs/screenshots/app/today-light.png" alt="Today" /><br /><sub><b>Today</b></sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/app/roadmap-light.png" alt="Roadmap" /><br /><sub><b>Roadmap</b></sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/app/lesson-dark.png" alt="Lesson in dark mode" /><br /><sub><b>Lesson</b> (dark)</sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/app/quiz-light.png" alt="Quiz" /><br /><sub><b>Quiz</b></sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/app/review-light.png" alt="Flashcard review" /><br /><sub><b>Review</b></sub></td>
    <td align="center"><img src="docs/screenshots/study/01-playlists.png" alt="Video playlists" /><br /><sub><b>Playlists</b></sub></td>
    <td align="center"><img src="docs/screenshots/study/03-syllabus-coverage.png" alt="Syllabus coverage" /><br /><sub><b>Syllabus coverage</b></sub></td>
    <td align="center"><img src="docs/screenshots/study/06-group.png" alt="Study group" /><br /><sub><b>Study groups</b></sub></td>
  </tr>
</table>

### On the desktop

<p align="center">
  <img src="docs/screenshots/desktop/lesson-1440-light.png" width="860" alt="Desktop lesson reader" />
</p>

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/desktop/today-1440-dark.png" alt="Today on desktop, dark" /><br /><sub><b>Today</b> (dark)</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/study/10-syllabus-desktop.png" alt="Syllabus mapping on desktop" /><br /><sub><b>Syllabus mapping</b></sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/desktop/lesson-1440-light-notes.png" alt="Lesson with notes" /><br /><sub><b>Notes beside the lesson</b></sub></td>
    <td align="center"><img src="docs/screenshots/engagement/09-public-card.png" alt="Shareable progress card" /><br /><sub><b>Shareable progress card</b></sub></td>
  </tr>
</table>

More screenshots live in [`docs/screenshots`](docs/screenshots).

## Tech stack

| Part | Tech |
|---|---|
| Web app and website (`apps/web`) | Next.js 15 (App Router), React 19, TypeScript, Tailwind 4 mapped onto the design tokens, TanStack Query, typed `openapi-fetch` client |
| API (`apps/api`) | FastAPI modular monolith plus a background worker, Postgres with pgvector |
| Auth, database and storage | Supabase |
| AI | Google Gemini (OpenAI supported) |
| Video lessons | YouTube Data API, with a curated catalogue as the fallback |
| Hosting | Vercel (`studypilot-web`, `studypilot-api`) |

```mermaid
flowchart LR
  U[Learner<br/>phone or laptop] --> W[Next.js web app<br/>Vercel]
  W -- Supabase Auth --> S[(Supabase<br/>Postgres + pgvector<br/>Storage)]
  W -- typed REST --> A[FastAPI API<br/>Vercel]
  A --> S
  A --> G[Gemini<br/>lessons, quizzes, RAG]
  A --> Y[YouTube Data API]
```

## Repository

```
apps/web                    Next.js app: the phone-first study app plus the marketing site (README inside)
apps/api                    FastAPI backend and worker (README inside)
studypilot-design-system    the design system: brand rules, tokens, fonts, component previews, reference bundle
docs/                       screenshots and brand images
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

<div align="center">

Created with ♥ by [rishicreates26](https://rishicreates20.github.io/portfolio)

</div>
