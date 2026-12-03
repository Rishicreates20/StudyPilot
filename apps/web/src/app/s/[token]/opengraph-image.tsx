import { ImageResponse } from "next/og";
import { fetchCardForPreview } from "./preview";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "StudyPilot progress card";

// Brand tokens (tokens.css, light theme). Fonts: Moubaru isn't redistributable, so the image uses the default sans.
const C = { canvas: "#faf9f6", sage: "#d6e1c6", ink: "#111827", muted: "#565c69", primary: "#2563eb", sun: "#f7dd78", track: "#e4e1d8" };

export default async function Image({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const card = await fetchCardForPreview(token);
  const pct = card?.progress_percent ?? 0;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: C.canvas, padding: 64, fontFamily: "sans-serif", color: C.ink }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 34, fontWeight: 700, letterSpacing: 3 }}>
          <div style={{ display: "flex", width: 56, height: 56, borderRadius: 14, background: C.primary, alignItems: "center", justifyContent: "center" }}>
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 3 3 10.5l7 2.5 2.5 7L21 3Z" />
              <path d="m10 13 4.5-4.5" />
            </svg>
          </div>
          STUDYPILOT
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 40, background: C.sage, borderRadius: 40, padding: 48, flex: 1 }}>
          <div style={{ fontSize: 30, color: C.muted, display: "flex" }}>
            {card ? (card.learner_name ? `${card.learner_name} is learning` : "Learning") : "Your goals. Your roadmap. Your progress."}
          </div>
          <div style={{ fontSize: 64, fontWeight: 800, marginTop: 8, textTransform: "uppercase", lineHeight: 1.05, display: "flex" }}>
            {card?.goal_title ?? "A personal learning coach"}
          </div>
          <div style={{ display: "flex", marginTop: "auto", flexDirection: "column", gap: 18 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 32 }}>
              <span>{card ? `${card.topics_completed} of ${card.topics_total} topics` : "Plan, learn, quiz, review"}</span>
              <span style={{ fontWeight: 700 }}>{card ? `${card.streak_days}-day streak` : ""}</span>
            </div>
            <div style={{ display: "flex", height: 28, borderRadius: 14, background: C.track }}>
              <div style={{ width: `${Math.max(4, pct)}%`, background: C.primary, borderRadius: 14 }} />
            </div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
