"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ds";
import type { IconName } from "@/components/ds";
import { useToast } from "@/components/providers/toast";
import { api, unwrap } from "@/lib/api/client";
import { errorMessage } from "@/lib/api/errors";
import type { ExportType } from "@/lib/api/types";

/** Starts an export job, waits for the file, then opens its short-lived download link. */
export function ExportButton(props: {
  type: ExportType;
  format?: "pdf" | "markdown" | "json" | "csv";
  goalId?: string;
  roadmapId?: string;
  topicId?: string;
  label: string;
  icon?: IconName;
  variant?: "secondary" | "ghost" | "primary";
  fullWidth?: boolean;
}) {
  const toast = useToast();
  const [exportId, setExportId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const status = useQuery({
    queryKey: ["export", exportId],
    enabled: !!exportId,
    queryFn: () => unwrap(api.GET("/api/v1/exports/{export_id}", { params: { path: { export_id: exportId! } } })),
    refetchInterval: (q) => (q.state.data && ["completed", "failed"].includes(q.state.data.status) ? false : 2000),
  });

  useEffect(() => {
    const e = status.data;
    if (!e) return;
    if (e.status === "completed" && e.download_url) {
      window.open(e.download_url, "_blank", "noopener");
      toast({ message: `${e.filename ?? "Your file"} is ready`, actionLabel: "Open again", onAction: () => window.open(e.download_url!, "_blank", "noopener") });
      setExportId(null);
    } else if (e.status === "failed") {
      toast({ tone: "error", message: "We couldn't make that file. Try again in a moment." });
      setExportId(null);
    }
  }, [status.data, toast]);

  async function start() {
    setStarting(true);
    try {
      const e = await unwrap(
        api.POST("/api/v1/exports", {
          body: { export_type: props.type, format: props.format ?? "pdf", goal_id: props.goalId, roadmap_id: props.roadmapId, topic_id: props.topicId },
        }),
      );
      setExportId(e.id);
    } catch (err) {
      toast({ tone: "error", message: errorMessage(err) });
    } finally {
      setStarting(false);
    }
  }

  const busy = starting || !!exportId;
  return (
    <Button variant={props.variant ?? "secondary"} icon={props.icon ?? "download"} fullWidth={props.fullWidth} loading={busy} onClick={start}>
      {busy ? "Preparing…" : props.label}
    </Button>
  );
}
