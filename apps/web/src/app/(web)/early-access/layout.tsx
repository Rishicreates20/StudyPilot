import type { Metadata } from "next";
import type { ReactNode } from "react";

// The page is a client component, so its metadata lives here. The link preview (title, description, image) comes
// from the root layout and app/opengraph-image.tsx.
export const metadata: Metadata = {
  title: "Free early access",
  description: "Join StudyPilot's free early access: a day-by-day study plan built from your goal, level and daily minutes.",
};

export default function EarlyAccessLayout({ children }: { children: ReactNode }) {
  return children;
}
