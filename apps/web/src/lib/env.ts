/** Public runtime configuration. Only NEXT_PUBLIC_* values reach the browser; no secrets belong here. */
export const env = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  apiBaseUrl: (process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000").replace(/\/+$/, ""),
};

/** Demo build: an in-browser sample API and a pretend sign-in, so the screens can be tried with no backend. */
export const isDemo =
  process.env.NEXT_PUBLIC_DEMO_MODE === "1" ||
  (process.env.NEXT_PUBLIC_DEMO_MODE !== "0" && !(env.supabaseUrl && env.supabaseAnonKey));

export const isAuthConfigured = isDemo || Boolean(env.supabaseUrl && env.supabaseAnonKey);

/**
 * Pre-launch build: the website asks visitors to join early access instead of creating an account, and the
 * no-account preview is hidden. Pair it with INVITE_ONLY=1 on the API so only invited testers can use the app.
 */
export const isPrelaunch = !isDemo && process.env.NEXT_PUBLIC_PRELAUNCH === "1";
