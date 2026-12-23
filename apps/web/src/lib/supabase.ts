"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env, isAuthConfigured, isDemo } from "./env";
import { parseRecoveryLink } from "./recovery";

let client: SupabaseClient | null = null;

/** Browser Supabase client, used only for authentication. All data goes through the FastAPI backend. */
export function getSupabase(): SupabaseClient {
  if (!isAuthConfigured) {
    throw new Error("Sign-in isn't set up. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.");
  }
  if (!client) {
    client = createClient(env.supabaseUrl, env.supabaseAnonKey, {
      auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
  }
  return client;
}

/** The current access token, refreshed by supabase-js when it is close to expiry. */
export async function getAccessToken(): Promise<string | null> {
  if (!isAuthConfigured) return null;
  const { data } = await getSupabase().auth.getSession();
  return data.session?.access_token ?? null;
}

/**
 * Emails a password-reset link. A PKCE link only works in the browser that asked for it, but people often ask in one
 * browser and open their email in another. So this one request uses the implicit flow, whose link carries its own
 * session and opens anywhere. Google sign-in and everything else stay on PKCE.
 */
export async function sendPasswordReset(email: string) {
  const mailer = createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "studypilot-password-reset" },
  });
  return mailer.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/reset-password` });
}

let recovery: Promise<boolean> | null = null;

/**
 * Signs in with the reset link that opened this page. Resolves to true when a new password can be set. Runs once per
 * page load, and takes the tokens out of the address bar first.
 */
export function openRecoveryLink(): Promise<boolean> {
  recovery ??= (async () => {
    if (isDemo) return false;
    const link = parseRecoveryLink(location.search, location.hash);
    if (link.kind !== "none") history.replaceState(history.state, "", location.pathname);
    const { auth } = getSupabase();
    if (link.kind === "invalid") return false;
    if (link.kind === "tokens") {
      const { error } = await auth.setSession({ access_token: link.access_token, refresh_token: link.refresh_token });
      return !error;
    }
    const { data } = await auth.getSession();
    // A code still in the URL is a PKCE link this browser couldn't use, whoever is signed in here.
    return Boolean(data.session) && !new URLSearchParams(location.search).has("code");
  })().catch(() => false);
  return recovery;
}
