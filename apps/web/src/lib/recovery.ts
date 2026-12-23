/** What a password-reset link left in the address bar. */
export type RecoveryLink =
  | { kind: "tokens"; access_token: string; refresh_token: string }
  | { kind: "invalid" }
  | { kind: "none" };

/**
 * Reads where a reset email lands: `#access_token=…&type=recovery` when the link worked, or `error=…` in the
 * query or the hash when Supabase refused it (expired or already used).
 */
export function parseRecoveryLink(search: string, hash: string): RecoveryLink {
  const query = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.replace(/^#/, ""));
  if (["error", "error_code", "error_description"].some((k) => query.has(k) || fragment.has(k))) return { kind: "invalid" };
  const access_token = fragment.get("access_token");
  const refresh_token = fragment.get("refresh_token");
  if (!access_token && !refresh_token) return { kind: "none" };
  if (!access_token || !refresh_token || fragment.get("type") !== "recovery") return { kind: "invalid" };
  return { kind: "tokens", access_token, refresh_token };
}
