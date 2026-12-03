The appearance control: **Light**, **Dark** and **System** in one pill track, with sun, moon and monitor icons.

- Picking a mode sets `data-theme` on `<html>` (`light` or `dark`) and `color-scheme`; **System** follows the device and keeps following it when the OS switches. The choice is saved in `localStorage` under `studypilot-theme` (pass `storageKey={null}` to skip saving) — sync it to the profile in Firestore if you want it on every device.
- To avoid a flash of the wrong theme, run `StudyPilot.applyTheme(StudyPilot.ThemeSwitcher.read())` in a tiny inline script in `<head>` before the app mounts.
- Full labels in Settings › Appearance (`fullWidth` on phones); `compact` (icons only, with accessible names) in a top bar.
- System is the default for new learners.
