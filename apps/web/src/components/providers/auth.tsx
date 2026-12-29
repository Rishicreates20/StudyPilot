"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { getSupabase } from "@/lib/supabase";
import { forgetLearningMemory, setMemoryOwner } from "@/features/learning-context/memory";
import { isAuthConfigured, isDemo } from "@/lib/env";
import { resetDemo } from "@/lib/demo/server";
import { setMonitoringUser } from "@/lib/monitoring";

interface AuthState {
  /** undefined while the stored session is being read. */
  session: Session | null | undefined;
  /** Signed in with "Try the demo first" (a Supabase anonymous user). */
  isPreview: boolean;
  /** Set after a password-recovery link was opened. */
  recovering: boolean;
  signOut: () => Promise<void>;
  /** Demo build only: start a pretend session. */
  demoSignIn: (name?: string) => void;
}

const DEMO_KEY = "studypilot-demo-signed-in";

function demoSession(name: string): Session {
  return {
    access_token: "demo", refresh_token: "demo", token_type: "bearer", expires_in: 3600,
    user: {
      id: "demo-user", aud: "authenticated", app_metadata: {}, created_at: new Date().toISOString(),
      is_anonymous: true, user_metadata: { full_name: name },
    },
  } as Session;
}

function readDemo(): Session | null {
  try {
    const name = localStorage.getItem(DEMO_KEY);
    return name !== null ? demoSession(name) : null;
  } catch {
    return null;
  }
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSessionState] = useState<Session | null | undefined>(isAuthConfigured ? undefined : null);
  // The learning memory switches account before any screen renders with the new session.
  const setSession = useCallback((s: Session | null) => {
    setMemoryOwner(s?.user.id ?? null);
    setSessionState(s);
  }, []);
  const [recovering, setRecovering] = useState(false);
  const qc = useQueryClient();

  useEffect(() => {
    if (isDemo) {
      setSession(readDemo());
      return;
    }
    if (!isAuthConfigured) return;
    const sb = getSupabase();
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = sb.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === "PASSWORD_RECOVERY") setRecovering(true);
      if (event === "SIGNED_OUT") qc.clear();
    });
    return () => data.subscription.unsubscribe();
  }, [qc, setSession]);

  const userId = session?.user?.id ?? null;
  useEffect(() => setMonitoringUser(userId), [userId]);

  const value = useMemo<AuthState>(
    () => ({
      session,
      recovering,
      isPreview: Boolean(session?.user?.is_anonymous),
      signOut: async () => {
        if (isDemo) {
          try { localStorage.removeItem(DEMO_KEY); } catch {}
          resetDemo();
          forgetLearningMemory(); // every demo learner has the same id
          setSession(null);
        } else if (isAuthConfigured) await getSupabase().auth.signOut();
        qc.clear();
      },
      demoSignIn: (name = "") => {
        try { localStorage.setItem(DEMO_KEY, name); } catch {}
        setSession(demoSession(name));
      },
    }),
    [session, recovering, qc, setSession],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
