Invites the learner to add StudyPilot to their home screen: the animated phone sticker, a display-face title, one honest sentence and **Install app** / **Not now** — or, on iPhone (`platform="ios"`), the two Safari steps (Share → Add to Home Screen), since iOS has no install button.

- Show it once, after the learner has finished their first lesson — never on first visit or mid-lesson. If they choose Not now, wait at least two weeks before asking again.
- On Android/desktop wire `onInstall` to the saved `beforeinstallprompt` event's `prompt()`; hide the card when the app is already installed (`display-mode: standalone`).
- Only promise what's true: don't mention offline use until the service worker actually caches lessons.
