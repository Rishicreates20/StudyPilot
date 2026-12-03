import { SCENES } from "../art";
import type { SceneName, SceneProps } from "../types";
import { cx, type CSSVars } from "../utils";

/** Wide 480×320 sticker scene. Always place it on `.sp-stage`. */
export function Scene({ name, animated, fluid, width = 480, shadow, label, className }: SceneProps) {
  const key: SceneName = SCENES[name] ? name : "home";
  const style: CSSVars = { "--art-shadow": (shadow || 3) + "px", width: fluid === false ? undefined : "100%", height: "auto" };
  return (
    <svg
      className={cx("sp-art", "sp-scene", "sp-scene--" + key, animated !== false && "sp-art--animated", className)}
      viewBox="0 0 480 320"
      width={fluid === false ? width : undefined}
      style={style}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      dangerouslySetInnerHTML={{ __html: SCENES[key]() }}
    />
  );
}
Scene.names = Object.keys(SCENES) as SceneName[];
