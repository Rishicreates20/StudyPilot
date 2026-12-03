Picks the interface language — **English**, **हिन्दी** (Hindi) and **ଓଡ଼ିଆ** (Odia) — each written in its own script, in a pill track with a languages icon.

- Sets `lang` on `<html>` (so screen readers and the Noto fallbacks pick the right voice and script) and saves the choice under `studypilot-lang`. Translating the strings is the app's job; this only chooses.
- The display face (Moubaru) has no Indic glyphs, so headings fall back to Noto Sans Devanagari / Oriya automatically — never uppercase-transform or letter-space Indic text.
- `compact` shows EN / हि / ଓ for tight spaces. Lives in Settings › Appearance and on the first onboarding step.
