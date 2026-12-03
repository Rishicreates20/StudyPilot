import { ART } from "../art";
import type { IllustrationName, IllustrationProps } from "../types";
import { cx, type CSSVars } from "../utils";

/** 2D sticker art (120×120) from the brand set; markup is the design system's own. */
export function Illustration({ name, size = 96, animated, float, background, label, className }: IllustrationProps) {
  const key: IllustrationName = ART[name] ? name : "book";
  let markup = ART[key];
  if (background === false) markup = markup.replace(/<circle[^>]*data-bg=""\/>/, "");
  const style: CSSVars = { "--art-shadow": Math.max(1.5, Math.round(size * 0.025 * 2) / 2) + "px" };
  return (
    <svg
      className={cx("sp-art", "sp-art--" + key, animated && "sp-art--animated", float && "sp-art--float", className)}
      width={size}
      height={size}
      viewBox="0 0 120 120"
      style={style}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
Illustration.names = Object.keys(ART) as IllustrationName[];
