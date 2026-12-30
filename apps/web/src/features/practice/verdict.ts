/** Words and colours for the judge's verdicts. */
export type VerdictCode = "AC" | "WA" | "TLE" | "MLE" | "RE" | "CE" | "SV" | "OLE" | "IE";
type Tone = "mastered" | "danger" | "developing" | "neutral";

export const VERDICTS: Record<VerdictCode, { label: string; tone: Tone }> = {
  AC: { label: "Accepted", tone: "mastered" },
  WA: { label: "Wrong answer", tone: "danger" },
  TLE: { label: "Too slow", tone: "developing" },
  MLE: { label: "Too much memory", tone: "developing" },
  RE: { label: "Crashed", tone: "danger" },
  CE: { label: "Didn't compile", tone: "danger" },
  SV: { label: "Not allowed", tone: "danger" },
  OLE: { label: "Too much output", tone: "developing" },
  IE: { label: "Runner error", tone: "neutral" },
};

export function verdictInfo(v: string): { label: string; tone: Tone } {
  return VERDICTS[v as VerdictCode] ?? VERDICTS.IE;
}

export const LANGUAGE_LABELS: Record<"py" | "cpp" | "c", string> = { py: "Python 3", cpp: "C++17", c: "C" };

export const DIFFICULTY: Record<"easy" | "medium", { label: string; tone: "competent" | "developing" }> = {
  easy: { label: "Easy", tone: "competent" },
  medium: { label: "Medium", tone: "developing" },
};
