/** Errors from the StudyPilot API, parsed from its standard envelope. */
export interface ErrorEnvelopeBody {
  code: string;
  message: string;
  retryable?: boolean;
  correlation_id?: string;
  details?: { field: string; issue: string }[] | null;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;
  readonly correlationId?: string;
  readonly details: { field: string; issue: string }[];

  constructor(status: number, body: Partial<ErrorEnvelopeBody>) {
    super(body.message || defaultMessage(status));
    this.name = "ApiError";
    this.status = status;
    this.code = body.code || (status === 0 ? "NETWORK_ERROR" : `HTTP_${status}`);
    this.retryable = body.retryable ?? (status === 0 || status === 429 || status >= 500);
    this.correlationId = body.correlation_id;
    this.details = body.details ?? [];
  }

  /** The issue reported for one request field, e.g. `title`. */
  fieldIssue(field: string): string | undefined {
    return this.details.find((d) => d.field === field || d.field.endsWith("." + field))?.issue;
  }
}

function defaultMessage(status: number): string {
  if (status === 0) return "We couldn't reach StudyPilot. Check your connection and try again.";
  if (status === 401) return "Your session has ended. Sign in again.";
  if (status === 404) return "We couldn't find that.";
  if (status === 429) return "That's a lot of requests. Wait a moment and try again.";
  if (status >= 500) return "Something went wrong on our side. Try again in a moment.";
  return "That didn't work. Try again.";
}

/** Builds an ApiError from any error payload (the envelope, FastAPI's `detail`, or nothing). */
export function toApiError(status: number, payload: unknown): ApiError {
  if (payload && typeof payload === "object") {
    const p = payload as Record<string, unknown>;
    if (p.error && typeof p.error === "object") return new ApiError(status, p.error as ErrorEnvelopeBody);
    if (typeof p.detail === "string") return new ApiError(status, { message: p.detail });
  }
  return new ApiError(status, {});
}

export function isApiError(e: unknown, code?: string): e is ApiError {
  return e instanceof ApiError && (code === undefined || e.code === code);
}

/** Codes the API uses when a learner (or the whole app) has used up today's allowance. */
const DAILY_LIMIT_CODES = new Set(["AI_DAILY_LIMIT", "TUTOR_DAILY_LIMIT", "AI_CAPACITY_REACHED", "DAILY_LIMIT_REACHED"]);

/** Today's allowance is used up: trying again before it resets won't help. */
export function isDailyLimit(e: unknown): e is ApiError {
  return e instanceof ApiError && DAILY_LIMIT_CODES.has(e.code);
}

/** Too many requests in a short time: fine again after a short wait. */
export function isRateLimited(e: unknown): e is ApiError {
  return e instanceof ApiError && e.status === 429 && !DAILY_LIMIT_CODES.has(e.code);
}

/** A short heading for an error notice. */
export function errorTitle(e: unknown, fallback = "That didn't load"): string {
  if (isDailyLimit(e)) return e.code === "AI_CAPACITY_REACHED" ? "StudyPilot is busy today" : "That's it for today";
  if (isRateLimited(e)) return "One moment";
  return fallback;
}

export function isNotFound(e: unknown): boolean {
  return e instanceof ApiError && e.status === 404;
}

/** The refused fields in words: `preferences.learning_context.target_company` is "target company". */
function invalidFields(e: ApiError): string[] {
  const names = e.details.map((d) => d.field.split(".").filter((part) => !/^\d+$/.test(part)).pop() ?? "");
  return [...new Set(names.filter((n) => n && n !== "body").map((n) => n.replace(/_/g, " ")))];
}

/** A sentence to show the learner for any thrown value. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    // The API's catch-all message says nothing useful; its more specific ones are written for the learner.
    const fields = e.message === "Some fields are invalid." ? invalidFields(e) : [];
    return fields.length ? `Check this and try again: ${fields.join(", ")}.` : e.message;
  }
  if (e instanceof Error && e.message) return e.message;
  return "Something went wrong. Try again.";
}
