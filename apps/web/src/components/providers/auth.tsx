"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { getSupabase } from "@/lib/supabase";
import { isAuthConfigured } from "@/lib/env";

interface AuthState {
  /** undefined while the stored session is being read. */
  session: Session | null | undefined;
  /** Signed in with "Try the demo first" (a Supabase anonymous user). */
  isPreview: boolean;
  /** Set after a password-recovery link was opened. */
  recovering: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(isAuthConfigured ? undefined : null);
  const [recovering, setRecovering] = useState(false);
  const qc = useQueryClient();

  useEffect(() => {
    if (!isAuthConfigured) return;
    const sb = getSupabase();
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = sb.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === "PASSWORD_RECOVERY") setRecovering(true);
      if (event === "SIGNED_OUT") qc.clear();
    });
    return () => data.subscription.unsubscribe();
  }, [qc]);

  const value = useMemo<AuthState>(
    () => ({
      session,
      recovering,
      isPreview: Boolean(session?.user?.is_anonymous),
      signOut: async () => {
        if (isAuthConfigured) await getSupabase().auth.signOut();
        qc.clear();
      },
    }),
    [session, recovering, qc],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
