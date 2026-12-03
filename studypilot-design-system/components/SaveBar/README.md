The save option: a floating ink pill that appears when a form has unsaved changes, with **Discard** and **Save changes**, then shows **Saving…**, **All changes saved** (green, then hide it after ~2s) or an error with **Try again**.

- Use on Settings and Profile edit, pinned above `MobileNav` in the thumb zone. Don't use it for single toggles that save instantly — show a `Toast` instead.
- `state`: `dirty` → `saving` → `saved` or `error`; `idle` renders nothing. Keep the form usable while saving; never lose typed text on error.
- Saving offline: save to the device, then say so — "Saved on this device. We'll sync when you're back online."
