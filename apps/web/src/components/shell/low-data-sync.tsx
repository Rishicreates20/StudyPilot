"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { applyLowData, rememberLowData, useLowData } from "@/lib/low-data";

/** Keeps <html data-low-data> and background refreshing in step with low-data mode. */
export function LowDataSync() {
  const { on, setting } = useLowData();
  const qc = useQueryClient();
  useEffect(() => {
    applyLowData(on);
    rememberLowData(setting);
    const q = qc.getDefaultOptions().queries ?? {};
    qc.setDefaultOptions({
      ...qc.getDefaultOptions(),
      queries: { ...q, refetchOnWindowFocus: !on, staleTime: on ? 5 * 60_000 : 30_000 },
    });
  }, [on, setting, qc]);
  return null;
}
