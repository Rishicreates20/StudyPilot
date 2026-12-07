export const ROLE_LABEL: Record<string, string> = { owner: "Owner", mentor: "Mentor", member: "Member" };

/** The link to send: opens the Join sheet with the code filled in (after sign-in). */
export function inviteLink(code: string, origin = typeof window !== "undefined" ? window.location.origin : ""): string {
  return `${origin}/groups?join=${encodeURIComponent(code)}`;
}

/** "ABCD-EFGH" for reading aloud or typing. */
export function formatCode(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}
