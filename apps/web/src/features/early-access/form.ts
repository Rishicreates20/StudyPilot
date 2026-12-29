/** The early-access form's values, checks and request body (kept apart from the page so they can be tested). */
import type { Attribution } from "./attribution";

export type MainGoal = "placements" | "semester_exams" | "new_skill" | "other";

export const GOALS: { value: MainGoal; label: string }[] = [
  { value: "placements", label: "Campus placements" },
  { value: "semester_exams", label: "Semester exams" },
  { value: "new_skill", label: "A new skill" },
  { value: "other", label: "Something else" },
];

/** The contact switch's label and the line under it. Together they're stored as the consent record. */
export const CONSENT_LABEL = "Email me about early access";
export const CONSENT_DETAIL =
  "An invitation when my group opens, and the odd update about early access. I can have my details deleted at " +
  "any time by replying to any of those emails.";
export const CONSENT_TEXT = `${CONSENT_LABEL}: ${CONSENT_DETAIL}`;

export interface EarlyAccessValues {
  name: string;
  email: string;
  college: string;
  gradYear: string;
  goal: MainGoal | "";
  targetMonth: string; // "YYYY-MM" from <input type="month">, or ""
  openToCall: boolean;
  isAdult: boolean;
  consent: boolean;
  website: string; // spam trap, never shown
}

export const EMPTY: EarlyAccessValues = {
  name: "", email: "", college: "", gradYear: "", goal: "", targetMonth: "", openToCall: false, isAdult: false,
  consent: false, website: "",
};

export type EarlyAccessErrors = Partial<Record<"name" | "email" | "gradYear" | "goal" | "isAdult" | "consent", string>>;

export function validateEarlyAccess(v: EarlyAccessValues, now = new Date()): EarlyAccessErrors {
  const e: EarlyAccessErrors = {};
  if (!v.name.trim()) e.name = "Enter your name.";
  if (!/^\S+@\S+\.\S+$/.test(v.email.trim())) e.email = "Enter your email address, like name@example.com.";
  // College and year are optional: plenty of learners aren't at college. A year is only checked when given.
  const year = Number(v.gradYear);
  const thisYear = now.getFullYear();
  if (v.gradYear.trim() && (!/^\d{4}$/.test(v.gradYear.trim()) || year < thisYear - 30 || year > thisYear + 8)) {
    e.gradYear = "Enter the year you graduate (or graduated), like 2027, or leave it empty.";
  }
  if (!v.goal) e.goal = "Pick what you're preparing for.";
  if (!v.isAdult) e.isAdult = "Early access is for people aged 18 or over.";
  if (!v.consent) e.consent = "Turn this on so we can email your invitation.";
  return e;
}

/** The POST /api/v1/early-access body. Call only after validateEarlyAccess returns no errors. */
export function toRequest(v: EarlyAccessValues, attribution: Attribution) {
  return {
    email: v.email.trim(),
    name: v.name.trim(),
    college: v.college.trim() || null,
    grad_year: v.gradYear.trim() ? Number(v.gradYear) : null,
    main_goal: v.goal as MainGoal,
    target_month: /^\d{4}-\d{2}$/.test(v.targetMonth) ? `${v.targetMonth}-01` : null,
    open_to_call: v.openToCall,
    is_adult: v.isAdult,
    consent_contact: v.consent,
    consent_text: CONSENT_TEXT,
    website: v.website || null,
    ...attribution,
  };
}
