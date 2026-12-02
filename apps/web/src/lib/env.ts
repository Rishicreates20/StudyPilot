/** Public runtime configuration. Only NEXT_PUBLIC_* values reach the browser; no secrets belong here. */
export const env = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  apiBaseUrl: (process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000").replace(/\/+$/, ""),
};

export const isAuthConfigured = Boolean(env.supabaseUrl && env.supabaseAnonKey);
