/** Shared by ThemeSwitcher and the inline <head> script (kept out of the client module so the server layout can read it). */
export const THEME_KEY = "studypilot-theme";

/** The same logic, as a string to run inline in <head> before React mounts (no flash of the wrong theme). */
export const THEME_BOOT_SCRIPT =
  `(function(){try{var m=localStorage.getItem("${THEME_KEY}")||"system";` +
  `var t=m==="system"?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):m;` +
  `var e=document.documentElement;e.setAttribute("data-theme",t);e.style.colorScheme=t;` +
  `var l=localStorage.getItem("studypilot-lang");if(l)e.setAttribute("lang",l);}catch(_){}})();`;
