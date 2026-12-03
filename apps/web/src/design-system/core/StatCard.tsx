import type { StatCardProps } from "../types";
import { cx } from "../utils";
import { Illustration } from "./Illustration";
import { Starburst } from "./Starburst";

export function StatCard({ value, label, icon, illustration, animated, tone = "lilac", size = 64, className }: StatCardProps) {
  return (
    <div className={cx("sp-stat", className)}>
      {illustration ? (
        <Illustration name={illustration} size={size} animated={animated} background={false} />
      ) : (
        <Starburst tone={tone} icon={icon} size={size} />
      )}
      <div>
        <p className="sp-stat__value">{value}</p>
        <p className="sp-stat__label">{label}</p>
      </div>
    </div>
  );
}
