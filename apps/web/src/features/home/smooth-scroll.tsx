"use client";

import { useEffect, type ReactNode } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ScrollSmoother } from "gsap/ScrollSmoother";

gsap.registerPlugin(ScrollTrigger, ScrollSmoother);

/**
 * Smooth scrolling only where it helps: a mouse or trackpad on a laptop-sized screen, with motion allowed.
 * Phones keep native scrolling (momentum is already smooth there) and "reduce motion" turns it off.
 */
export const SMOOTH_QUERY = "(min-width: 1024px) and (pointer: fine) and (prefers-reduced-motion: no-preference)";

/** Fired when the smoother starts or stops, so pinned sections can rebuild against the right scroller. */
export const SMOOTH_EVENT = "sp:smooth";

export function navOffset(): number {
  return document.querySelector<HTMLElement>(".sp-wnav")?.offsetHeight ?? 72;
}

export function SmoothScroll({ children }: { children: ReactNode }) {
  useEffect(() => {
    const mm = gsap.matchMedia();
    mm.add(SMOOTH_QUERY, () => {
      const root = document.documentElement;
      root.style.setProperty("--sp-nav-h", `${navOffset()}px`);
      root.classList.add("sp-smooth");
      const smoother = ScrollSmoother.create({ wrapper: "#sp-smooth-wrapper", content: "#sp-smooth-content", smooth: 0.9 });

      // In-page links ("#how", "/#rules") would jump the native scroller; glide the smoother there instead.
      const onClick = (e: MouseEvent) => {
        const a = (e.target as Element | null)?.closest?.("a");
        if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey) return;
        const url = new URL(a.href, location.href);
        if (url.pathname !== location.pathname || !url.hash) return;
        const target = document.querySelector(url.hash);
        if (!target) return;
        e.preventDefault();
        smoother.scrollTo(target, true, `top ${navOffset()}px`);
        history.replaceState(null, "", url.hash);
      };
      document.addEventListener("click", onClick);
      window.dispatchEvent(new Event(SMOOTH_EVENT));
      if (location.hash) {
        const target = document.querySelector(location.hash);
        if (target) requestAnimationFrame(() => smoother.scrollTo(target, false, `top ${navOffset()}px`));
      }
      return () => {
        document.removeEventListener("click", onClick);
        smoother.kill();
        root.classList.remove("sp-smooth");
        window.dispatchEvent(new Event(SMOOTH_EVENT));
      };
    });
    return () => mm.revert();
  }, []);

  return (
    <div id="sp-smooth-wrapper">
      <div id="sp-smooth-content">{children}</div>
    </div>
  );
}
