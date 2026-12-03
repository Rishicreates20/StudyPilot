"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/providers/auth";

/**
 * The signed-out screens end the session when they open, so "Sign out" anywhere is just a link to them
 * (and the auth gate never bounces the learner to a blank sign-in form first).
 * Returns whether the session that ended was a preview (anonymous) one, whose data can't be recovered.
 */
export function useSignOutOnArrival(): { done: boolean; wasPreview: boolean } {
  const { session, isPreview, signOut } = useAuth();
  const started = useRef(false);
  const [state, setState] = useState({ done: false, wasPreview: false });
  useEffect(() => {
    if (session === undefined || started.current) return; // still loading the session
    started.current = true;
    if (!session) {
      setState({ done: true, wasPreview: false });
      return;
    }
    const preview = isPreview;
    void signOut().finally(() => setState({ done: true, wasPreview: preview }));
  }, [session, isPreview, signOut]);
  return state;
}
