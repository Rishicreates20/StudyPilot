import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { Providers } from "@/components/providers";
import { THEME_BOOT_SCRIPT } from "@/design-system/theme-boot";

export const metadata: Metadata = {
  title: { default: "StudyPilot", template: "%s · StudyPilot" },
  description: "Your goals. Your roadmap. Your progress. A personal learning coach that plans, teaches, quizzes and revises with you.",
  icons: { icon: "/studypilot-mark.svg" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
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
      <body className="sp-grid">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
