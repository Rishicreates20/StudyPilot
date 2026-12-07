"use client";

import type { ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { DesktopShell, MobileNav, PortalFrame } from "@/components/ds";
import type { IconName } from "@/components/ds";
import { AppSideNav, useDesktopShell } from "./desktop";

/**
 * The app's portal: edge-to-edge on phones, a centred 440px frame on a graph-paper canvas from 640px.
 * Signed-in screens at ≥1024px use DesktopShell (SideNav + the page) instead of the phone frame.
 */
export function Frame({ children }: { children: ReactNode }) {
  const desktop = useDesktopShell();
  if (desktop) {
    return (
      <DesktopShell sidebar={<AppSideNav />}>
        <div className="app-desk">{children}</div>
      </DesktopShell>
    );
  }
  return (
    <div className="app-stage">
      <PortalFrame>{children}</PortalFrame>
    </div>
  );
}

const NAV: { id: string; label: string; icon: IconName; href: string; match: string[] }[] = [
  { id: "today", label: "Today", icon: "house", href: "/today", match: ["/today", "/notifications", "/profile", "/groups"] },
  { id: "roadmap", label: "Roadmap", icon: "map", href: "/roadmap", match: ["/roadmap", "/goals", "/syllabus"] },
  { id: "review", label: "Review", icon: "layers", href: "/review", match: ["/review"] },
  { id: "vault", label: "Vault", icon: "library", href: "/vault", match: ["/vault", "/playlists"] },
];

/** The four destinations: Today, Roadmap, Review, Vault. Hidden in the quiz and the lesson reader, and on desktop. */
export function Nav() {
  const pathname = usePathname();
  const router = useRouter();
  const desktop = useDesktopShell();
  if (desktop) return null; // SideNav carries the destinations on desktop.
  const active = NAV.find((n) => n.match.some((m) => pathname.startsWith(m)))?.id;
  return (
    <div className="app-nav">
      <MobileNav
        items={NAV.map(({ id, label, icon, href }) => ({ id, label, icon, href }))}
        active={active}
        onChange={(id, e) => {
          const item = NAV.find((n) => n.id === id);
          if (!item || e.metaKey || e.ctrlKey) return;
          e.preventDefault();
          router.push(item.href);
        }}
      />
    </div>
  );
}
