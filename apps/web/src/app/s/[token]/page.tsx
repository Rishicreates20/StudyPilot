import type { Metadata } from "next";
import { fetchCardForPreview } from "./preview";
import { PublicShare } from "./public-share";

type Params = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { token } = await params;
  const card = await fetchCardForPreview(token);
  const title = card ? `${card.learner_name ? `${card.learner_name}'s` : "A"} progress on ${card.goal_title}` : "A StudyPilot progress card";
  const description = card
    ? `${card.progress_percent}% of the roadmap done, ${card.topics_completed} of ${card.topics_total} topics, on a ${card.streak_days}-day study streak.`
    : "Your goals. Your roadmap. Your progress.";
  return { title, description, robots: { index: false }, openGraph: { title, description, type: "website" }, twitter: { card: "summary_large_image", title, description } };
}

export default async function SharePage({ params }: Params) {
  const { token } = await params;
  return <PublicShare token={token} />;
}
