"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { isApiError } from "@/lib/api/errors";

/** The API answers PRACTICE_OFF while coding practice is switched off (PRACTICE_ENABLED on the API). The section
 *  isn't launched yet, so a learner who opens a /practice link is sent back to Today instead of seeing an error. */
export function isPracticeOff(error: unknown): boolean {
  return isApiError(error, "PRACTICE_OFF");
}

export function useLeaveIfPracticeOff(error: unknown): boolean {
  const router = useRouter();
  const off = isPracticeOff(error);
  useEffect(() => {
    if (off) router.replace("/today");
  }, [off, router]);
  return off;
}
