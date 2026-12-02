import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@/design-system/tokens.css";
import "@/design-system/bundle.css";
import "./app.css";
import { Providers } from "@/components/providers";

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

// Applies the saved theme and language before first paint so the page never flashes the wrong theme.
const bootScript = `(function(){try{var m=localStorage.getItem("studypilot-theme")||"system";var t=m==="system"?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):m;var e=document.documentElement;e.setAttribute("data-theme",t);e.style.colorScheme=t;var l=localStorage.getItem("studypilot-lang");if(l)e.setAttribute("lang",l);}catch(_){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
      </head>
      <body className="sp-grid">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
