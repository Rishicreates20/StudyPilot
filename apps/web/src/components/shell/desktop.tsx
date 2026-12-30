"use client";

import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { SideNav, type IllustrationName, type SideNavItem } from "@/components/ds";
import { useAuth } from "@/components/providers/auth";
import { isDemo } from "@/lib/env";
import { useDueCards, useMe, usePracticeSuggestion, useUnreadCount } from "@/lib/api/queries";

/** The width at which signed-in screens leave the phone frame for DesktopShell. */
export const DESKTOP_QUERY = "(min-width: 1024px)";

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(DESKTOP_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/** True on laptop and desktop widths (≥1024px). False on the server and for the first client render. */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(DESKTOP_QUERY).matches, () => false);
}

const PrivateRoute = createContext(false);

/** Marks the signed-in part of the app, where wide screens get DesktopShell instead of the phone frame. */
export function PrivateRouteProvider({ children }: { children: ReactNode }) {
  return <PrivateRoute.Provider value>{children}</PrivateRoute.Provider>;
}

/** True when this screen is signed-in app and the window is ≥1024px wide. */
export function useDesktopShell(): boolean {
  const priv = useContext(PrivateRoute);
  const desktop = useIsDesktop();
  return priv && desktop;
}

/** Playlists and study groups need the real API, so the demo (which has neither) leaves them out of its menus. */
const ITEMS: (SideNavItem & { href: string; match: string[] })[] = [
  { id: "today", label: "Today", icon: "house", href: "/today", match: ["/today", "/onboarding"] },
  { id: "roadmap", label: "Roadmap", icon: "map", href: "/roadmap", match: ["/roadmap", "/goals", "/learn", "/quiz", "/syllabus"] },
  { id: "review", label: "Review", icon: "layers", href: "/review", match: ["/review"] },
  { id: "vault", label: "Vault", icon: "library", href: "/vault", match: ["/vault"] },
  ...(isDemo ? [] : [
    { id: "playlists", label: "Playlists", icon: "list-video" as const, href: "/playlists", match: ["/playlists"] },
    { id: "groups", label: "Study groups", icon: "users" as const, href: "/groups", match: ["/groups"] },
  ]),
  { id: "notifications", label: "Notifications", icon: "bell", href: "/notifications", match: ["/notifications"] },
];
/** Shown only to learners whose profile is about computer science (or while they're on a practice screen). */
const PRACTICE: SideNavItem & { href: string; match: string[] } =
  { id: "practice", label: "Coding practice", icon: "code", href: "/practice", match: ["/practice"] };

const AVATARS: IllustrationName[] = ["student", "mentor"];

interface AppSideNavProps {
  outline?: ReactNode;
  outlineTitle?: string;
  footer?: ReactNode;
}

/** SideNav wired to the router: the five destinations, Review and Notifications counts, and the learner. */
export function AppSideNav(props: AppSideNavProps) {
  const { session } = useAuth();
  return session ? <SignedInSideNav {...props} /> : <SideNavFor {...props} />;
}

function SignedInSideNav(props: AppSideNavProps) {
  const me = useMe();
  const due = useDueCards();
  const unread = useUnreadCount();
  const practice = usePracticeSuggestion(!isDemo);
  const p = me.data;
  const avatar = AVATARS.find((a) => a === p?.avatar);
  return (
    <SideNavFor
      {...props}
      practice={!!practice.data?.suggested}
      counts={{ review: due.data?.items.length ?? 0, notifications: unread.data ?? 0 }}
      user={p ? { name: p.display_name || p.email?.split("@")[0] || "You", avatar, meta: [p.class_label, p.plan_tier === "free" ? "Free" : p.plan_tier].filter(Boolean).join(" · ") } : undefined}
    />
  );
}

function SideNavFor({ outline, outlineTitle, footer, counts, user, practice }: AppSideNavProps & { counts?: Record<string, number>; user?: { name: string; avatar?: IllustrationName; meta?: string }; practice?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const items = practice || pathname.startsWith("/practice") ? [...ITEMS.slice(0, 4), PRACTICE, ...ITEMS.slice(4)] : ITEMS;
  const active = items.find((n) => n.match.some((m) => pathname.startsWith(m)))?.id;
  const go = (href: string) => (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    router.push(href);
  };
  return (
    <SideNav
      items={items.map(({ id, label, icon, href }) => ({ id, label, icon, href, count: counts?.[id] || undefined }))}
      active={active}
      onNavigate={(id, e) => {
        const item = items.find((n) => n.id === id);
        if (item) go(item.href)(e);
      }}
      homeHref="/today"
      outline={outline}
      outlineTitle={outlineTitle}
      footer={footer}
      user={user ? { ...user, href: "/profile", onClick: go("/profile") } : undefined}
    />
  );
}
