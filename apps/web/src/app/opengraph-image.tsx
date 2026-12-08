import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

// The link preview for every page that doesn't set its own (the share pages under /s/[token] do).
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "StudyPilot: from learning confusion to learning clarity. Your goal in, a day-by-day study plan out.";

// Brand tokens (tokens.css, light theme). Fonts: Moubaru isn't redistributable, so the image uses Noto Sans (OFL) from
// public/fonts; the default sans has no bold weight.
const C = { canvas: "#faf9f6", sage: "#d6e1c6", ink: "#111827", muted: "#565c69", primary: "#2563eb", sun: "#f7dd78", line: "#1b1e2b" };

const DAYS = [
  { day: 1, topic: "Processes", today: true },
  { day: 2, topic: "CPU scheduling", today: false },
  { day: 3, topic: "Deadlocks", today: false },
];

export default async function Image() {
  const fonts = join(process.cwd(), "public", "fonts");
  const [regular, bold] = await Promise.all([readFile(join(fonts, "NotoSans-Regular.ttf")), readFile(join(fonts, "NotoSans-Bold.ttf"))]);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: C.canvas, padding: 64, fontFamily: "Noto Sans", color: C.ink }}>
        <div style={{ display: "flex", flexDirection: "column", width: 620 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 32, fontWeight: 700, letterSpacing: 3 }}>
            <div style={{ display: "flex", width: 56, height: 56, borderRadius: 14, background: C.primary, alignItems: "center", justifyContent: "center" }}>
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 3 3 10.5l7 2.5 2.5 7L21 3Z" />
                <path d="m10 13 4.5-4.5" />
              </svg>
            </div>
            STUDYPILOT
          </div>
          <div style={{ display: "flex", marginTop: 40, fontSize: 54, fontWeight: 700, lineHeight: 1.06, textTransform: "uppercase" }}>
            From learning confusion to learning clarity
          </div>
          <div style={{ display: "flex", marginTop: 22, fontSize: 30, lineHeight: 1.3, color: C.muted }}>
            Your goal in, a day-by-day study plan out.
          </div>
          <div style={{ display: "flex", marginTop: "auto" }}>
            <div style={{ display: "flex", background: C.primary, color: "#ffffff", fontSize: 28, fontWeight: 700, padding: "16px 30px", borderRadius: 999 }}>
              Free early access for students
            </div>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, marginLeft: 48, background: C.sage, borderRadius: 36, padding: 32, gap: 16 }}>
          <div style={{ display: "flex", fontSize: 26, fontWeight: 700, color: C.muted }}>Your roadmap</div>
          {DAYS.map((d) => (
            <div key={d.day} style={{ display: "flex", alignItems: "center", gap: 16, background: "#ffffff", border: `3px solid ${C.line}`, borderRadius: 22, padding: "14px 18px" }}>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: 64, height: 64, borderRadius: 16, background: d.today ? C.sun : "#cfdcff", fontSize: 14, fontWeight: 700 }}>
                <span>DAY</span>
                <span style={{ fontSize: 28, fontWeight: 700 }}>{d.day}</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: 24, fontWeight: 700 }}>{d.topic}</span>
                <span style={{ fontSize: 18, color: C.muted }}>Lesson · quick quiz</span>
              </div>
            </div>
          ))}
          <div style={{ display: "flex", marginTop: "auto", fontSize: 18, color: C.muted }}>Fits your goal, level and minutes</div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Noto Sans", data: regular, weight: 400, style: "normal" },
        { name: "Noto Sans", data: bold, weight: 700, style: "normal" },
      ],
    },
  );
}
