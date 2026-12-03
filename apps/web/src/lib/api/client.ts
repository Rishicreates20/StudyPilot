"use client";

import createClient, { type Middleware } from "openapi-fetch";
import type { paths } from "./schema";
import { env, isDemo } from "../env";
import { demoFetch } from "../demo/server";
import { getAccessToken } from "../supabase";
import { ApiError, toApiError } from "./errors";

const auth: Middleware = {
  async onRequest({ request }) {
    const token = await getAccessToken();
    if (token) request.headers.set("Authorization", `Bearer ${token}`);
    return request;
  },
};

/** Typed client for the FastAPI backend, generated from apps/api/openapi.json (`npm run gen:api`). */
export const api = createClient<paths>(
  isDemo ? { baseUrl: env.apiBaseUrl, fetch: demoFetch } : { baseUrl: env.apiBaseUrl },
);
if (!isDemo) api.use(auth);

type Result<T> = { data?: T; error?: unknown; response: Response };

/**
 * Awaits an openapi-fetch call and returns its data, or throws an ApiError built from the error envelope.
 * Network failures become an ApiError with status 0.
 */
export async function unwrap<T>(call: Promise<Result<T>>): Promise<T> {
  let res: Result<T>;
  try {
    res = await call;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, {});
  }
  if (res.error !== undefined || !res.response.ok) throw toApiError(res.response.status, res.error);
  return res.data as T;
}

/** A fresh Idempotency-Key for AI generation writes, so a retried tap doesn't create a second copy. */
export function idempotencyKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
