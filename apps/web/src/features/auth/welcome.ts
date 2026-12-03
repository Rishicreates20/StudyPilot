/** Set once the learner leaves the welcome cards, so they're shown once per install. */
export const WELCOME_SEEN_KEY = "studypilot-welcome-seen";

export function welcomeSeen(): boolean {
  try {
    return localStorage.getItem(WELCOME_SEEN_KEY) === "1";
  } catch {
    return true;
  }
}
