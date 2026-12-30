import type { TutorDone, TutorMessage } from "@/lib/api/types";
import { ApiError, toApiError, type ErrorEnvelopeBody } from "@/lib/api/errors";
import { env, isDemo } from "@/lib/env";
import { getAccessToken } from "@/lib/supabase";

/** Splits a server-sent event stream into events, however the network cuts it up. */
export function sseParser(onEvent: (name: string, data: unknown) => void) {
  let rest = "";
  return (chunk: string) => {
    rest += chunk;
    const blocks = rest.split("\n\n");
    rest = blocks.pop() ?? "";
    for (const block of blocks) {
      const name = /^event: (.+)$/m.exec(block)?.[1];
      const data = /^data: (.+)$/m.exec(block)?.[1];
      if (name && data) onEvent(name, JSON.parse(data));
    }
  };
}

/**
 * Sends one message and calls `onText` with each piece of the reply as it's written, and `onSearching`
 * if it searches the web first. Resolves once the reply is complete. openapi-fetch reads whole responses, so this one call uses fetch directly.
 */
export async function askTutor(body: TutorMessage, onText: (text: string) => void, signal: AbortSignal, onSearching?: () => void): Promise<TutorDone> {
  if (isDemo) return demoReply(body, onText, signal);
  const token = await getAccessToken();
  let res: Response;
  try {
    res = await fetch(`${env.apiBaseUrl}/api/v1/ai/tutor/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
      signal,
    });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new ApiError(0, {});
  }
  if (!res.ok || !res.body) throw toApiError(res.status, await res.json().catch(() => null));

  let done: TutorDone | null = null;
  let failed: ErrorEnvelopeBody | null = null;
  const parse = sseParser((name, data) => {
    if (name === "token") onText((data as { text: string }).text);
    else if (name === "searching") onSearching?.();
    else if (name === "done") done = data as TutorDone;
    else if (name === "error") failed = data as ErrorEnvelopeBody;
  });
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { value, done: end } = await reader.read();
      if (end) break;
      parse(decoder.decode(value, { stream: true }));
    }
  } catch (e) {
    if (signal.aborted) throw e;
    throw new ApiError(0, { message: "The connection dropped before the reply was finished. Send your question again." });
  }
  if (failed) throw new ApiError(503, failed);
  if (!done) throw new ApiError(0, { message: "The reply stopped partway. Send your question again." });
  return done;
}

async function demoReply(body: TutorMessage, onText: (text: string) => void, signal: AbortSignal): Promise<TutorDone> {
  const text = `Sample reply to “${body.message}”. In the real app your tutor answers from the lesson on your screen and your own notes, and remembers what you've asked before.`;
  for (const word of text.split(/(?<= )/)) {
    await new Promise((r) => setTimeout(r, 35));
    signal.throwIfAborted();
    onText(word);
  }
  return { history_id: null, unsaved: false, citations: [] };
}
