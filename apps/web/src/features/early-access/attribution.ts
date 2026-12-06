/**
 * Where an early-access sign-up came from: UTM tags and a referral code from the URL a visitor landed on.
 * Visitors usually land on the homepage and only later open the form, so the first tags seen in a browser
 * session are kept in sessionStorage and sent with the form. Names and emails never go in a URL.
 */
export interface Attribution {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  referred_by_code?: string;
}

const KEY = "studypilot-attribution";
const UTM = ["utm_source", "utm_medium", "utm_campaign", "utm_content"] as const;
const CODE = /^[A-Za-z0-9]{6,16}$/;

/** Reads the tags from a query string. Values are trimmed and cut to 100 characters; a malformed ref is ignored. */
export function parseAttribution(search: string): Attribution {
  const params = new URLSearchParams(search);
  const out: Attribution = {};
  for (const k of UTM) {
    const v = params.get(k)?.trim().slice(0, 100);
    if (v) out[k] = v;
  }
  const ref = params.get("ref")?.trim();
  if (ref && CODE.test(ref)) out.referred_by_code = ref.toUpperCase();
  return out;
}

/** First touch wins within a session: tags already stored are kept, missing ones are filled in. */
export function mergeAttribution(stored: Attribution, incoming: Attribution): Attribution {
  const hasUtm = UTM.some((k) => stored[k]);
  const out: Attribution = { ...stored };
  if (!hasUtm) for (const k of UTM) if (incoming[k]) out[k] = incoming[k];
  if (!out.referred_by_code && incoming.referred_by_code) out.referred_by_code = incoming.referred_by_code;
  return out;
}

export function readAttribution(): Attribution {
  try {
    const raw = sessionStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as unknown) : null;
    return v && typeof v === "object" ? (v as Attribution) : {};
  } catch {
    return {};
  }
}

/** Call on page load: stores this URL's tags (if any) and returns what the session has so far. */
export function captureAttribution(search: string): Attribution {
  const merged = mergeAttribution(readAttribution(), parseAttribution(search));
  try {
    if (Object.keys(merged).length) sessionStorage.setItem(KEY, JSON.stringify(merged));
  } catch {}
  return merged;
}
