// Server-side error tracking for rendering errors. A no-op unless NEXT_PUBLIC_SENTRY_DSN is set.
import type { Instrumentation } from "next";

const dsn = (process.env.NEXT_PUBLIC_SENTRY_DSN ?? "").trim();
const enabled = Boolean(dsn) && process.env.NEXT_PUBLIC_DEMO_MODE !== "1";

export async function register() {
  if (!enabled) return;
  const [S, { sentryOptions }] = await Promise.all([import("@sentry/nextjs"), import("@/lib/monitoring")]);
  S.init(sentryOptions());
}

export const onRequestError: Instrumentation.onRequestError = async (...args) => {
  if (!enabled) return;
  const S = await import("@sentry/nextjs");
  S.captureRequestError(...args);
};
