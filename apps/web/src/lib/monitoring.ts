/**
 * Error tracking with Sentry. Off unless NEXT_PUBLIC_SENTRY_DSN is set, and never in the demo build.
 * The SDK is loaded lazily, so it adds nothing to the bundle the learner downloads until it is switched on.
 * Only the learner's id is sent: no email, no request bodies, no tokens.
 */
import { ApiError } from "./api/errors";
import { isDemo } from "./env";

type SentryModule = typeof import("@sentry/nextjs");
type SentryEvent = Parameters<NonNullable<Parameters<SentryModule["init"]>[0]>["beforeSend"] & object>[0];

export const sentryDsn = (process.env.NEXT_PUBLIC_SENTRY_DSN ?? "").trim();
export const monitoringEnabled = Boolean(sentryDsn) && !isDemo;
const environment = process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || process.env.NEXT_PUBLIC_VERCEL_ENV || "production";

let sdk: Promise<SentryModule> | null = null;
const load = () => (monitoringEnabled ? (sdk ??= import("@sentry/nextjs")) : null);

/** Drops auth headers, query strings that may carry tokens, and any user field but the id. */
export function scrubEvent<T extends Pick<SentryEvent, "request" | "user">>(event: T): T {
  const req = event.request;
  if (req) {
    if (req.headers) {
      for (const k of Object.keys(req.headers)) {
        if (/^(authorization|cookie|apikey)$/i.test(k)) req.headers[k] = "[Filtered]";
      }
    }
    delete req.cookies;
    delete req.data;
    if (req.url) req.url = req.url.split("#")[0];
  }
  if (event.user) event.user = event.user.id ? { id: event.user.id } : {};
  return event;
}

export function sentryOptions() {
  return {
    dsn: sentryDsn,
    environment,
    tracesSampleRate: 0,
    sendDefaultPii: false,
    beforeSend: <E extends SentryEvent>(e: E) => scrubEvent(e),
  };
}

export function initClientMonitoring(): void {
  load()?.then((S) => S.init(sentryOptions())).catch(() => {});
}

/** Worth reporting: our bugs and server failures. Not: validation, auth, limits, not-found or offline. */
export function shouldReport(e: unknown): boolean {
  if (e instanceof ApiError) return e.status >= 500;
  return true;
}

export function reportError(e: unknown, context?: Record<string, string>): void {
  if (!shouldReport(e)) return;
  load()
    ?.then((S) =>
      S.withScope((scope) => {
        if (e instanceof ApiError) {
          scope.setTag("api_error_code", e.code);
          if (e.correlationId) scope.setTag("correlation_id", e.correlationId);
        }
        if (context) scope.setContext("studypilot", context);
        S.captureException(e);
      }),
    )
    .catch(() => {});
}

export function setMonitoringUser(id: string | null): void {
  load()?.then((S) => S.setUser(id ? { id } : null)).catch(() => {});
}
