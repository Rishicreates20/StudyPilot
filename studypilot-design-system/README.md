StudyPilot is a learning coach that turns a goal into a day-by-day roadmap, teaches each topic, quizzes it and schedules flashcards. The interface is a **tactile study desk**: warm graph-paper `canvas`, big rounded sage panels holding white cards, pill-shaped controls, one cobalt action colour, sun-yellow for "keep going", lilac and coral starbursts for personality, and condensed uppercase Moubaru headings over calm Noto Sans text. It is mobile-first — a native-feeling portal with every primary action in the thumb zone.

## Website and app are separate

StudyPilot has two surfaces that share one core — tokens, fonts, illustrations, `Scene`s and the **Core** components (buttons, forms, badges, progress, learning cards) — but never share layout. Components are grouped by where they live: **Core · …** works everywhere, **App · …** is phone-only, **Web · …** is website-only. Don't mix them on one screen.

| | Website (`Web · …`) | App (`App · …`) |
|---|---|---|
| Job | Explain, convince, sign in/up, sign out | Study every day |
| Frame | Full width, content capped at `content-max` (1200px), 12-column feel | Phone: `PortalFrame` edge-to-edge. Laptop/desktop (≥1024px): `DesktopShell` with sidebar and rail — never the 440px phone frame |
| Navigation | `WebNav` at the top (72px, links + Sign in / Get started), menu drawer under 860px | `TopBar` + 4-tab `MobileNav` at the bottom |
| Headline | `display-hero` 72px (48px under 900px), section titles 48px | `display-lg` 40px screen titles; never `display-hero` |
| Primary action | In the hero and `CtaBand`; buttons sit inline | Full-width `size="lg"` in the thumb zone |
| Rhythm | `space-16` section padding, `space-8` gaps | `space-4` gutters, `space-4`–`space-6` stacking |
| Interaction | Hover lifts on cards, links underline on hover | Press scales to 98%, sheets, swipe |
| Art | `Scene` beside the copy in a sage panel; feature illustrations at 88px | `Scene` at the top of Welcome / Sign in / Signed out; 40–56px illustrations in rows |
| Footer | `WebFooter`: columns + the animated credit | `Footer` (credit only) at the end of scrolling pages |
| Pages | WebHomePage, WebSignIn, WebSignOut | AppWelcome, AuthScreen, AppSignOut, Onboarding, Today, Quiz, Library, Notifications, Profile, Celebration |

- **Desktop app (signed in, ≥1024px):** the app does **not** sit in the 440px phone frame on a laptop. It uses `DesktopShell` — `SideNav` on the left (`sidebar-width`), the page in the middle, an optional right rail (`rail-width`, hidden under 1280px) for `SuggestionList` and `CommentThread`. The lesson reader (DesktopLessonReader) uses a `ReaderToolbar` with breadcrumb, timer, text size, bookmark and **Focus mode**, which hides both side columns and widens the text. Reading text is 17px/30px in a `reading-max` column, with boxes (`Callout`, `KeyTerms`, two-up info boxes) breaking up long sections. Name the topic once: the article h1, not again in the bar. Components for this surface are in the **Desktop · …** groups.
- **Art stage:** scenes always sit on `art-stage` (`.sp-stage`), a light sage panel that stays light in dark mode so the sticker outlines read. Titles and controls go outside it.
- **Same story on both:** homepage/welcome use the `home` scene, sign-in uses `signin`, signed-out uses `signout`. The words match too ("Welcome back", "You're signed out").
- **Sign-out:** both surfaces end on a signed-out screen that says what is kept; never drop the learner on a blank sign-in form.

## Principles

1. **Paper and ink.** Grounds are `canvas` → `panel-sage` / `surface-sunken` → `surface`. Separate with space and hairlines (`border`), not shadows; only floating things (sheets, flashcards, summaries) cast `shadow-float`.
2. **One action colour.** `primary` (cobalt) is the main action, active state, progress fill, link and focus ring — nothing else. `sun` is the resume nudge. Every other hue is decoration or meaning, never a second CTA.
3. **Thumb zone.** The screen's main action sits in the bottom 40%: full-width `Button size="lg"` above `MobileNav`, or in a `Sheet` footer.
4. **Playful, not noisy.** One `Starburst`-led accent per card, at most three accent hues on a screen. No gradients, glows, emoji or decorative blobs.
5. **Honest state.** Local data appears instantly — no spinner. Say where data lives ("Saved on this device") and never show placeholder numbers as real.
6. **Every state exists.** Loading (`Skeleton`), empty (`EmptyState`), offline and errors (`NoticeBanner`) are designed, not improvised.

## Content fundamentals

- Talk to the learner as **you**, about the product as **we**: "Upload as many files as you can so we can build a better plan." "We'll keep your progress on this device and sync it later."
- **Sentence case** for buttons, labels, sheet descriptions and body: "Continue lesson", "Add your child", "Browse files". Display headings are written in sentence case too and the display style uppercases them — never type in caps.
- Buttons are verbs that name the result: "Get access", "Invite", "Resume reading", "Practice again". Loading labels end in an ellipsis: "Generating…".
- Short and encouraging without hype: "Ready for the next topic." "Review the weak concept." Errors say what failed and what to do: "Couldn't load your roadmap. Check your connection and try again."
- Numbers are real and tabular: "7 lessons", "12 hours", "Day 3 of 8", "×2.2". Durations as "12 min", "24m today", intervals as "4d", "< 1 hr".
- No emoji. Learning content may be Hindi or Odia — never truncate, uppercase or restyle Indic text; the font stacks fall back automatically.

### Placeholders for study material

StudyPilot holds four kinds of material, each with one art piece, one tint and one empty-state line — keep them paired everywhere (`SourceCard`, `EmptyState kind`, the **LibraryScreen** and **AddSourceSheet** patterns):

| Material | Art · tint | Empty state | Field placeholders |
|---|---|---|---|
| Notes | `notebook` · `panel-sage` | "No notes yet — Save your class notes here — upload a file or paste the text." → Add notes | "e.g. Chapter 4 — Index laws", "Paste your class notes here…" |
| Quizzes | `quiz` · `lilac` | "No quizzes yet — Finish a lesson to unlock its quiz: three questions, about two minutes." → Continue lesson | none: quizzes come from lessons, never added by hand |
| Videos and links | `video` / `link` · `primary-soft` / `developing-soft` | "No videos or links yet — Save a video lesson or an article you want to study from, so it's here when you need it." → Add a link | "https://youtube.com/watch?v=…", hint "YouTube, Khan Academy or any article" |
| Assignments | `assignment` · `coral` | "No assignments yet — Add homework or a worksheet with its due date, so you can see what's coming up." → Upload assignment | "e.g. Algebra worksheet 3", a date picker for Due |

- While a list loads or a new source is being added, show `SourceCard placeholder` rows of the right type — never a spinner over the list.
- Placeholders are examples of a good answer ("e.g. …"), never the label repeated, and never fake content made to look real.

## Colour

- Page ground is `canvas`; add the graph-paper pattern with class `sp-grid` (24px `grid-line` rules) on hero and onboarding screens only — never behind reading text.
- **Panels** (`Panel`, 32px radius): `panel-sage` is the signature ground for steps, hero areas and headers; `surface-sunken` for neutral groupings and stat tiles. `lilac`, `sun` and `primary-soft` panels at most once per screen.
- **Cards and controls** sit on `surface`; sheets and floating summaries on `surface-elevated`.
- Text: `ink` on every ground; `ink-muted` for metadata on `canvas`, `surface`, `surface-sunken` and `panel-sage`. On coloured fills use the matching `on-*` token: `on-primary`, `on-sun`, `on-lilac`, `on-coral`. `sun` keeps dark `on-sun` text in both themes.
- Control outlines use `border-strong` (≥3:1); `border` is for decorative hairlines only.
- **Mastery bands** come as triplets — solid for icons, fills and rings, `-soft` for tinted grounds, `-ink` for text on them: `mastered` (≥85%, emerald), `competent` (70–84%, cyan), `developing` (1–69%, amber), `not-assessed` (0, stone). `danger` follows the same pattern for wrong answers and errors.
- **Colour never works alone.** Correct/incorrect carry a check / X icon with an accessible name, mastery badges carry the band word, rating buttons carry the word and the interval.
- Accent roles: `lilac` = lessons and the tutor/parent voice; `sun` = time, streaks and resuming; `coral` = in progress and "Again"; `primary-soft` = the learner, sources and selections.
- Lesson code always sits in a dark `code-bg` frame with `code-ink`, in both themes.
- Every text pair named in a token's usage is ≥4.5:1 and every control outline, icon and focus ring ≥3:1, in light and dark.

### Light, dark and system

- Three modes, chosen with `ThemeSwitcher`: **Light** (studio paper), **Dark** (true black, each layer in front lighter) and **System**, which follows the device and is the default. Every token has a value in both themes; build nothing that only works in one.
- The mode is saved on the device (`localStorage` key `studypilot-theme`) and, when signed in, in the learner's profile. Apply it in `<head>` before the app mounts so the page never flashes the wrong theme.
- Theme changes switch instantly — no colour transitions on large surfaces.

## Typography

- **Moubaru Bold** (`display`) — condensed, uppercase, for screen titles (`display-lg`, the page's one h1), panel and sheet titles and stat values (`display-md`), card and row titles (`display-sm`), and one hero number per screen (`display-xl`). Never below 20px, never for paragraphs, buttons, math, code or anything the learner typed. Short phrases only — two lines at most.
- **Noto Sans** (`sans`) — everything else. `body` (14/20) by default; `body-lg` (16/26) for lesson reading text at `reading-max`, and for inputs on phones; `title` (18/26 bold) for sentence-case headings inside cards and for quiz questions; `label` (14 bold) for buttons, chips and form labels; `caption` (12/16) for metadata and nav labels — never smaller.
- **Noto Sans Mono** (`mono`) — `code` for lesson samples, `metric` for the focus timer, interval multipliers and chart axes.
- Hindi and Odia fall back to Noto Sans Devanagari and Noto Sans Oriya inside every stack.
- Headings balance their lines; paragraphs use `text-wrap: pretty`; numbers use tabular figures.

### Font licences

Noto families are SIL OFL (`licenses/OFL-noto.txt`). **Moubaru** is a demo font under the 1001Fonts Free For Personal Use licence (`licenses/moubaru-eula.txt`): fine for personal and portfolio use, but StudyPilot needs a commercial licence from its author (alitdesign.net) before it earns money, and the font may not be modified or redistributed. Keep this system private while it holds the file.

## Spacing, size and layout

- 4px base: `space-2` between tap targets and chips, `space-3` between option cards and rows, `space-4` phone gutters, `space-5` card padding, `space-6` panel padding and the gap between panels, `space-8` section rhythm on wide screens.
- Controls are pills: `control-md` (44px) by default, `control-lg` (52px) for the thumb-zone primary, `control-sm` (36px) inside cards. Quiz options are at least `option-min` (56px).
- **Portal frame:** below 640px the app is edge-to-edge at `100dvh` with safe-area insets; from 640px it centres in a `portal-width` (440px) `PortalFrame` with `radius-2xl` and `shadow-frame`, on a `sp-grid` canvas.
- Navigation is four destinations in `MobileNav` (`nav-height`): Today, Roadmap, Review, Vault. Everything else is a drill-down or a `Sheet`. Quiz and lesson reader hide the nav.

## Shape and depth

- Radii step up with size: `radius-sm` keycaps and code, `radius-md` icon chips, `radius-lg` option cards and rows, `radius-xl` cards and sheet tops, `radius-2xl` panels and the portal frame, `radius-full` for every button, chip, input, badge and track.
- `shadow-sm` on secondary buttons sitting on a panel; `shadow-float` on sheets, flashcards and floating summaries; `shadow-frame` on the portal frame only.
- No coloured side-borders on cards or callouts — tint the fill instead (`Callout`).

## Focus and states

- Keyboard focus: a 2px solid `focus-ring` with 2px offset on every interactive element, ≥3:1 on `canvas`, `surface` and `panel-sage`.
- Press: buttons, chips and option cards scale to 98%. Hover darkens fills slightly or switches to `surface-sunken`. Disabled is 50% opacity.
- Selected chip = `sun` fill; selected option card = cobalt border on `primary-soft`; current tab = cobalt pill; current header link = inverted `ink` pill.
- Invalid fields get a `danger` outline, `aria-invalid`, and a message in `danger-ink` with an icon.
- Banners: errors interrupt (`role="alert"`), everything else is polite (`role="status"`).

## Accounts, saving and sign-off

- **Sign in / create account** (AuthScreen pattern): Continue with Google first, then email and `PasswordInput`; "Forgot password?"; a "Try the demo first" ghost button that opens preview mode with the `NoticeBanner` "Preview mode — Sign in to sync study time across devices." Use Google's official button assets in the app.
- **Profile** (`ProfileCard`, ProfileScreen pattern): show only details the learner gave; avatars are illustrated (`Avatar` with `student` / `mentor`), not photo uploads by default.
- **Saving:** forms with several fields use `SaveBar` (Unsaved changes → Saving… → All changes saved); a single switch saves at once and confirms with a `Toast`. Offline saves say so: "Saved on this device. We'll sync when you're back online."
- **Footer:** scrolling pages outside the study loop end with `Footer` — "Created with ♥ by rishicreates26", the beating heart, the paper plane crossing on its dashed trail. Keep the credit line intact.

## Onboarding, celebrations, notifications, language and install

- **Onboarding** (OnboardingWizard pattern): three steps — goal (input, topic chips, language), daily minutes (`MinutesPicker`, with the plan length from `planDays`), and a ready screen ending in "Start day 1". New learners default to System theme, English and 30 minutes.
- **Celebrations** (CelebrationScreen pattern, `Confetti`): only for Mastered topics, a finished roadmap or a best streak. Name the topic and score; the confetti falls once and is hidden under reduced motion.
- **Notifications** (NotificationsScreen pattern, `NotificationItem`): study reminders at a chosen time and days; ask for permission only when the learner turns the reminder on. Unread items are tinted `primary-soft` with a dot; times are relative ("Now", "2h ago").
- **Language** (`LanguageSwitcher`): English, हिन्दी, ଓଡ଼ିଆ, each in its own script; sets `lang` on `<html>`. Hindi and Odia strings need review by a native speaker before release.
- **Install** (`InstallPrompt`): after the first finished lesson, never on first visit; Android/desktop get an Install button, iPhone gets the Share → Add to Home Screen steps. Don't promise offline use until it works.

## Iconography

- **Lucide** line icons (`lucide-react` in the app, the same paths in `Icon` here) at a 1.75px stroke in `currentColor`: 16px in buttons, chips and badges, 18–20px in nav and banners.
- The **Starburst** — a 12-point badge in `lilac`, `sun`, `coral`, `primary-soft` or sage — holds one icon or a 1–3 character number for badges, file types and plan features.
- **2D sticker art** (`Illustration`) is the brand's illustration set: flat objects (`book`, `clock`, `cards`, `plane`, `trophy`, `bulb`, `target`, `notebook`) and two avatars (`student`, `mentor`), each with a 3px `art-line` outline, an offset sticker shadow and fills from the fixed `art-*` palette, so they look the same in both themes. Use them on the home screen, stat tiles, list rows, empty states, onboarding and celebrations — never inside buttons, nav or badges, which keep line icons. No emoji, stock illustrations or third-party mascots.
- Decorative icons are `aria-hidden`; icon-only buttons (`IconButton`) always have a `label`.
- The only brand mark is the paper plane (`assets/Logos`, rendered live by `Logo`).

## Motion

- Short and physical, always explaining a change. Buttons, tab pill, checkboxes: spring `stiffness 400, damping 30`. Flashcard flip and swipe snap-back: spring `260 / 24` (CSS fallback 450ms). Screen and sheet entrances: 220ms `cubic-bezier(.22, 1, .36, 1)`, sliding up 2.5rem. Progress bars 300ms, rings 500ms, `ease-out`.
- Animate transform and opacity only (plus width/stroke for progress).
- **Home screen motion:** sections rise in one after another (`sp-enter`, 80ms stagger, 550ms), headline numbers count up (`CountUp`, 900ms), rings sweep in, streak days pop in. Illustrations may idle-loop slowly (`animated`, `float`) — the hero piece and at most one more per screen. Confetti falls once, on milestones only. Everywhere else, nothing loops except the loading spinner and skeleton pulse.
- Under `prefers-reduced-motion` everything collapses to instant cross-fades: flips swap faces, sheets appear, pulses and illustration loops stop, counters show their final value. Wrap the app in motion's `<MotionConfig reducedMotion="user">`.
- Haptics: `navigator.vibrate(10)` on quiz submit and card flip, where supported.

## Building screens

**App:** `PortalFrame` → `TopBar` → content in `space-4` gutters with `space-4`–`space-6` rhythm → thumb-zone action → `MobileNav` (see the **App · Screens** group). **Website:** `WebNav` → `WebHero` → sections in `sp-wsection` (`content-max`, `space-16`) → `CtaBand` → `WebFooter` (see the **Web · Pages** group).
