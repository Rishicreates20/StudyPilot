"use client";

/** Website chrome (Web · components only). Never used inside the app's PortalFrame. */
import { Button, WebFooter, WebNav } from "@/components/ds";
import type { WebLink } from "@/components/ds";
import { useAuth } from "@/components/providers/auth";

export const AUTHOR_HREF = "https://rishicreates20.github.io/portfolio";

const FOOTER_COLUMNS = [
  { title: "Product", links: [{ label: "Features", href: "/#features" }, { label: "How it works", href: "/#how" }, { label: "Open the app", href: "/today" }] },
  { title: "Account", links: [{ label: "Sign in", href: "/login" }, { label: "Create account", href: "/login?mode=signup" }] },
  { title: "Project", links: [{ label: "GitHub", href: "https://github.com/Rishicreates20/StudyPilot" }] },
];

export function SiteNav({ links = [] }: { links?: WebLink[] }) {
  const { session } = useAuth();
  const signedIn = Boolean(session);
  return (
    <WebNav
      homeHref="/"
      links={links}
      actions={
        signedIn ? (
          <>
            <Button key="o" variant="ghost" size="sm" href="/logged-out">Sign out</Button>
            <Button key="a" size="sm" href="/today" iconEnd="arrow-right">Open the app</Button>
          </>
        ) : (
          <>
            <Button key="s" variant="ghost" size="sm" href="/login">Sign in</Button>
            <Button key="g" size="sm" href="/login?mode=signup">Get started</Button>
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
            <Button fullWidth href="/login?mode=signup">Get started</Button>
            <Button variant="secondary" fullWidth href="/login">Sign in</Button>
          </>
        )
      }
    />
  );
}

export function SiteFooter() {
  return <WebFooter authorHref={AUTHOR_HREF} columns={FOOTER_COLUMNS} />;
}
