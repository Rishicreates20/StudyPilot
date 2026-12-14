"use client";

/** Website chrome (Web · components only). Never used inside the app's PortalFrame. */
import { Button, ThemeSwitcher, WebFooter, WebNav } from "@/components/ds";
import type { WebLink } from "@/components/ds";
import { useAuth } from "@/components/providers/auth";
import { isDemo, isPrelaunch } from "@/lib/env";

export const AUTHOR_HREF = "https://rishicreates20.github.io/portfolio";

/** Where a signed-out visitor is sent to start: the early-access form before launch, sign-up after. */
export const START = isPrelaunch
  ? { href: "/early-access", label: "Join early access" }
  : { href: "/login?mode=signup", label: "Start a plan" };

/** The demo: sample data in the browser, no account. The demo build opens its own app; elsewhere, the demo site. */
export const DEMO_HREF = isDemo ? "/welcome" : "https://studypilot-demo.vercel.app";

const FOOTER_COLUMNS = [
  {
    title: "StudyPilot",
    links: [
      { label: "How it works", href: "/#how" },
      { label: "The rules", href: "/#rules" },
      { label: "Try the demo", href: DEMO_HREF },
      isPrelaunch ? { label: "Early access", href: "/early-access" } : { label: "Open the app", href: "/today" },
    ],
  },
  {
    title: "Account",
    links: [
      { label: "Sign in", href: "/login" },
      isPrelaunch ? { label: "Join early access", href: "/early-access" } : { label: "Create account", href: "/login?mode=signup" },
    ],
  },
  {
    title: "Project",
    links: [
      { label: "GitHub", href: "https://github.com/Rishicreates20/StudyPilot" },
      { label: "Privacy", href: "/privacy" },
      { label: "Terms", href: "/terms" },
    ],
  },
];

export function SiteNav({ links = [] }: { links?: WebLink[] }) {
  const { session } = useAuth();
  const signedIn = Boolean(session);
  return (
    <WebNav
      homeHref="/"
      links={links}
      // The nav keeps the logo, the links, Sign in and one button; the theme control lives in the footer.
      themeSwitcher={false}
      actions={
        signedIn ? (
          <>
            <Button key="o" variant="ghost" size="sm" href="/logged-out">Sign out</Button>
            <Button key="a" size="sm" href="/today" iconEnd="arrow-right">Open the app</Button>
          </>
        ) : (
          <>
            <Button key="s" variant="ghost" size="sm" href="/login">Sign in</Button>
            <Button key="g" size="sm" href={START.href}>{START.label}</Button>
          </>
        )
      }
      drawerActions={
        signedIn ? (
          <>
            <Button fullWidth href="/today" iconEnd="arrow-right">Open the app</Button>
            <Button variant="secondary" fullWidth href="/logged-out">Sign out</Button>
          </>
        ) : (
          <>
            <Button fullWidth href={START.href}>{START.label}</Button>
            <Button variant="secondary" fullWidth href="/login">Sign in</Button>
          </>
        )
      }
    />
  );
}

export function SiteFooter() {
  return (
    <WebFooter
      authorHref={AUTHOR_HREF}
      tagline="A study planner that shows its working."
      brandExtra={<ThemeSwitcher compact />}
      columns={FOOTER_COLUMNS}
    />
  );
}
