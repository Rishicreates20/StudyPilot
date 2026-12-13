import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import Script from "next/script";
import "./globals.css";
import { Providers } from "@/components/providers";
import { THEME_BOOT_SCRIPT } from "@/design-system/theme-boot";

// Link previews (X, LinkedIn, WhatsApp) need absolute image URLs on a domain crawlers can open. The per-deployment
// *.vercel.app URLs sit behind Vercel Authentication, so point at the public production domain unless told otherwise.
// `||` rather than `??`: an empty NEXT_PUBLIC_SITE_URL must fall back too, since `new URL("")` throws.
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://studypilot-web-ten.vercel.app";
const SHARE_TITLE = "StudyPilot · From learning confusion to learning clarity";
const SHARE_DESCRIPTION =
  "Your goal in, a day-by-day study plan out, with lessons, quick quizzes and reviews of what you missed. Free early access for students.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "StudyPilot", template: "%s · StudyPilot" },
  description: "Your goals. Your roadmap. Your progress. A personal learning coach that plans, teaches, quizzes and revises with you.",
  icons: { icon: "/studypilot-mark.svg" },
  // The preview image itself is app/opengraph-image.tsx, which Next adds to every page that doesn't set its own.
  openGraph: { type: "website", siteName: "StudyPilot", title: SHARE_TITLE, description: SHARE_DESCRIPTION },
  twitter: { card: "summary_large_image", title: SHARE_TITLE, description: SHARE_DESCRIPTION },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // StudyPilot draws its own dark theme, so browsers should not darken the page themselves.
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf9f6" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0d11" },
  ],
};


export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* ThemeSwitcher logic, run before React mounts so the page never flashes the wrong theme. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="sp-grid" suppressHydrationWarning>
        <Providers>{children}</Providers>
        {/* Vercel Web Analytics: the script Vercel serves on its own deployments, without the npm package. */}
        {process.env.VERCEL ? (
          <>
            <Script id="vercel-analytics-queue" strategy="afterInteractive">
              {"window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };"}
            </Script>
            <Script src="/_vercel/insights/script.js" strategy="afterInteractive" />
          </>
        ) : null}
      </body>
    </html>
  );
}
