"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env, isAuthConfigured } from "./env";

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
