"use client";

import { useCallback, useEffect, useState } from "react";
import {
  defaultLearningMemory,
  dismissProfileReminderMemory,
  loadLearningMemory,
  resetProfileFieldsMemory,
  saveLearningMemory,
  trackTopicSelection,
  updateLearnerProfileMemory,
  hasConfiguredProfileContext,
  type LearnerProfileContext,
  type PersistentLearningMemory,
} from "./memory";
import type { Profile } from "@/lib/api/types";

export function useLearningMemory(serverProfile?: Profile | null) {
  const [memory, setMemory] = useState<PersistentLearningMemory>(() => defaultLearningMemory());
  const [loaded, setLoaded] = useState(false);
  const [accountChecked, setAccountChecked] = useState(false);

  const refresh = useCallback(() => {
    setMemory(loadLearningMemory());
    setLoaded(true);
  }, []);

  useEffect(() => {
    refresh();
    const onUpdate = () => refresh();
    window.addEventListener("studypilot:memory-updated", onUpdate);
    window.addEventListener("storage", onUpdate);
    return () => {
      window.removeEventListener("studypilot:memory-updated", onUpdate);
      window.removeEventListener("storage", onUpdate);
    };
  }, [refresh]);

  // Sync from server profile preferences ONLY when local memory is completely unconfigured.
  // Never automatically reset, clear, or overwrite existing local profile fields.
  useEffect(() => {
    if (!serverProfile) return;
    setAccountChecked(true);
    const serverCtx = serverProfile.preferences?.learning_context;
    if (!serverCtx) return;
    const current = loadLearningMemory();
    const localEmpty =
      !current.profile.exam_or_certification &&
      !current.profile.target_company &&
      !current.profile.role_or_apprenticeship &&
      !current.profile.learning_goals &&
      current.profile.preferred_subjects.length === 0;
    const serverHasData =
      Boolean(serverCtx.exam_or_certification) ||
      Boolean(serverCtx.target_company) ||
      Boolean(serverCtx.role_or_apprenticeship) ||
      Boolean(serverCtx.learning_goals) ||
      (serverCtx.preferred_subjects?.length ?? 0) > 0;
    if (localEmpty && serverHasData) {
      const next = updateLearnerProfileMemory({
        status: serverCtx.status ?? current.profile.status,
        exam_or_certification: serverCtx.exam_or_certification ?? "",
        target_company: serverCtx.target_company ?? "",
        role_or_apprenticeship: serverCtx.role_or_apprenticeship ?? "",
        learning_goals: serverCtx.learning_goals ?? "",
        preferred_subjects: serverCtx.preferred_subjects ?? [],
        skill_level: serverCtx.skill_level ?? (serverProfile.learning_level as LearnerProfileContext["skill_level"]) ?? "beginner",
      });
      setMemory(next);
    }
  }, [serverProfile]);

  const updateProfileContext = useCallback((patch: Partial<LearnerProfileContext>) => {
    const next = updateLearnerProfileMemory(patch);
    setMemory(next);
    return next;
  }, []);

  const dismissReminder = useCallback((activitySignature: string) => {
    const next = dismissProfileReminderMemory(activitySignature);
    setMemory(next);
    return next;
  }, []);

  const resetProfileFieldsWithConfirmation = useCallback((confirmed: boolean) => {
    const next = resetProfileFieldsMemory(confirmed);
    setMemory(next);
    return next;
  }, []);

  const recordTopic = useCallback((title: string) => {
    const next = trackTopicSelection(title);
    setMemory(next);
    return next;
  }, []);

  const clearCache = useCallback(() => {
    const current = loadLearningMemory();
    current.contentCache = {};
    const next = saveLearningMemory(current);
    setMemory(next);
    return next;
  }, []);

  return {
    memory,
    profileContext: memory.profile,
    /**
     * Whether `profileContext` is really this learner's profile. Until then it is the empty default, and an empty field
     * must not be read as "nothing saved", or saving it back erases what the learner wrote.
     */
    profileReady: loaded && (accountChecked || hasConfiguredProfileContext(memory.profile)),
    updateProfileContext,
    dismissReminder,
    resetProfileFieldsWithConfirmation,
    recordTopic,
    clearCache,
    refresh,
  };
}
