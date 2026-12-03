"use client";

import { useEffect } from "react";
import { reportError } from "@/lib/monitoring";

/** Last-resort screen when the app itself crashes. Reports the error, then offers a reload. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportError(error, error.digest ? { digest: error.digest } : undefined);
  }, [error]);
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: 24, maxWidth: 480, margin: "0 auto" }}>
        <h1 style={{ fontSize: 22 }}>Something went wrong</h1>
        <p>StudyPilot hit a problem it couldn&apos;t recover from. Your progress is saved.</p>
        <button type="button" onClick={() => reset()} style={{ padding: "10px 16px", fontSize: 16 }}>
          Try again
        </button>
      </body>
    </html>
  );
}
