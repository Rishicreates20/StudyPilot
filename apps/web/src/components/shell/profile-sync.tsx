"use client";

import { useEffect } from "react";
import { applyTheme } from "@/components/ds";
import { useMe } from "@/lib/api/queries";

/** Applies the theme and language saved in the learner's profile, so they follow them to a new device. */
export function ProfileSync() {
  const me = useMe();
  useEffect(() => {
    const p = me.data;
    if (!p) return;
    try {
      if (!localStorage.getItem("studypilot-theme") && p.theme) {
        localStorage.setItem("studypilot-theme", p.theme);
        applyTheme(p.theme as "light" | "dark" | "system");
      }
      if (!localStorage.getItem("studypilot-lang") && p.preferred_language) {
        localStorage.setItem("studypilot-lang", p.preferred_language);
        document.documentElement.setAttribute("lang", p.preferred_language);
      }
    } catch {}
  }, [me.data]);
  return null;
}
