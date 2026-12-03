import type { IconName, MasteryBadgeProps } from "../types";
import { Badge } from "./Badge";

export type MasteryBand = "mastered" | "competent" | "developing" | "not-assessed";

/** ≥85 mastered, 70–84 competent, 1–69 developing, 0 or none not assessed. */
export function masteryBand(score?: number | null): MasteryBand {
  if (score == null || score <= 0) return "not-assessed";
  if (score >= 85) return "mastered";
  if (score >= 70) return "competent";
  return "developing";
}

const BAND: Record<MasteryBand, [string, IconName]> = {
  mastered: ["Mastered", "trophy"],
  competent: ["Competent", "check"],
  developing: ["Developing", "target"],
  "not-assessed": ["Not assessed", "circle-alert"],
};

/** Band word + icon (+ score), so colour never works alone. */
export function MasteryBadge({ score, band, showScore, className }: MasteryBadgeProps) {
  const b = band || masteryBand(score);
  const label = BAND[b][0] + (score != null && score > 0 && showScore !== false ? " · " + Math.round(score) + "%" : "");
  return <Badge tone={b} icon={BAND[b][1]} className={className}>{label}</Badge>;
}
MasteryBadge.band = masteryBand;
