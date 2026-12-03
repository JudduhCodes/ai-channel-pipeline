// Channel art in the Evidence look: the profile picture and the YouTube banner.
// Render with: npx remotion still src/index.ts ChannelIcon out/icon.png   (and ChannelBanner)
import React from "react";
import { AbsoluteFill } from "remotion";
import { Background, Brackets, monoLabel } from "./components";
import { ThemeProvider, themes } from "./theme";

const t = themes.evidence;

const Dot: React.FC<{ size: number }> = ({ size }) => (
  <div style={{ width: size, height: size, borderRadius: size / 2, background: t.accent, boxShadow: `0 0 ${size * 1.2}px ${t.accent}` }} />
);

// 800 x 800. YouTube crops it to a circle and shows it as small as 98 px, so it's one bold mark.
export const ChannelIcon: React.FC = () => (
  <ThemeProvider id="evidence">
    <AbsoluteFill style={{ background: t.base }}>
      <Background />
      <AbsoluteFill style={{ background: "radial-gradient(circle at 50% 50%, rgba(108,196,240,0.10), transparent 62%)" }} />
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
        <div style={{ position: "relative", width: 470, height: 470, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center" }}>
          <Brackets size={78} color="rgba(108,196,240,0.75)" />
          <div style={{ fontFamily: t.display, fontWeight: 700, fontSize: 330, lineHeight: 0.8, color: t.text, letterSpacing: -4,
            textShadow: "0 0 60px rgba(108,196,240,0.35)", marginTop: 26 }}>EN</div>
          <div style={{ position: "absolute", right: 38, top: 38 }}><Dot size={38} /></div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  </ThemeProvider>
);

// 2560 x 1440. Only the middle 1546 x 423 shows everywhere, so the words stay inside it;
// the rest is texture that wide screens see.
export const ChannelBanner: React.FC = () => {
  const safeW = 1546;
  const safeH = 423;
  return (
    <ThemeProvider id="evidence">
      <AbsoluteFill style={{ background: t.base }}>
        <Background />
        <AbsoluteFill style={{ background: "radial-gradient(ellipse 50% 30% at 50% 50%, rgba(108,196,240,0.10), transparent 70%)" }} />
        {/* Faint case-file details outside the safe area, for desktop and TV. */}
        <div style={{ position: "absolute", left: 140, top: 600, ...monoLabel(t, 24, "rgba(232,229,222,0.28)"), lineHeight: 2.1 }}>
          <div>Case 0001</div><div>Status · open</div><div>Exhibits · weekly</div>
        </div>
        <div style={{ position: "absolute", right: 140, top: 600, textAlign: "right", ...monoLabel(t, 24, "rgba(232,229,222,0.28)"), lineHeight: 2.1 }}>
          <div>AI and work</div><div>AI in everyday life</div><div>The AI race</div>
        </div>
        <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
          <div style={{ position: "relative", width: safeW - 120, height: safeH - 60, display: "flex", flexDirection: "column",
            justifyContent: "center", alignItems: "center" }}>
            <Brackets size={46} color="rgba(108,196,240,0.6)" />
            <div style={{ display: "flex", alignItems: "center", gap: 18, ...monoLabel(t, 26, "rgba(232,229,222,0.75)") }}>
              <Dot size={14} /> On record
            </div>
            <div style={{ fontFamily: t.display, fontWeight: 700, fontSize: 168, lineHeight: 1, color: t.text, letterSpacing: 4,
              textTransform: "uppercase", margin: "18px 0 22px", textShadow: "0 0 50px rgba(108,196,240,0.3)" }}>
              Exhibit <span style={{ color: t.accent2 }}>Next</span>
            </div>
            <div style={{ fontFamily: t.body, fontWeight: 600, fontSize: 38, color: "rgba(232,229,222,0.85)" }}>
              What AI is changing, and what it means for you. Shown with evidence.
            </div>
          </div>
        </AbsoluteFill>
      </AbsoluteFill>
    </ThemeProvider>
  );
};
