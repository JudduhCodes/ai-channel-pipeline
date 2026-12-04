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

// ---------- thumbnails (1280 x 720) ----------
// The style guide's rules: one huge Barlow line of at most 4 words, one red element, a window or paper
// scrap as the picture, the grid behind. It has to read at phone size.

const Win: React.FC<{ tag: string; children: React.ReactNode; style?: React.CSSProperties }> = ({ tag, children, style }) => (
  <div style={{ background: "rgba(21,23,26,0.96)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 8,
    boxShadow: "0 30px 70px rgba(0,0,0,0.65)", overflow: "hidden", ...style }}>
    <div style={{ height: 40, borderBottom: "1px solid rgba(255,255,255,0.08)", display: "flex", alignItems: "center", gap: 10, padding: "0 16px",
      ...monoLabel(t, 15, "rgba(232,229,222,0.6)"), textTransform: "lowercase" }}>
      <div style={{ width: 9, height: 9, borderRadius: 5, background: "#3DD68C" }} />{tag}
    </div>
    {children}
  </div>
);

const Frame: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ThemeProvider id="evidence">
    <AbsoluteFill style={{ background: t.base }}>
      <Background />
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 70% 45%, rgba(108,196,240,0.10), transparent 60%)" }} />
      {children}
      <Brackets inset={16} size={30} color="rgba(255,255,255,0.25)" />
    </AbsoluteFill>
  </ThemeProvider>
);

const Big: React.FC<{ children: React.ReactNode; size?: number; style?: React.CSSProperties }> = ({ children, size = 150, style }) => (
  <div style={{ fontFamily: t.display, fontWeight: 700, fontSize: size, lineHeight: 0.92, color: t.text, textTransform: "uppercase",
    letterSpacing: 1, textShadow: "0 6px 30px rgba(0,0,0,0.8)", ...style }}>{children}</div>
);

// Each thumbnail takes its words from props, so the pipeline can make one for every video.
// `lines` is the big headline (2 or 3 lines); the last line is cyan.
export type ThumbProps = {
  variant: "number" | "list" | "ladder";
  lines?: string[];
  value?: string; // number: the big red figure, e.g. "−19%"
  label?: string; // number: the line under it
  tag?: string; // the window's title bar
  items?: { text: string; gone: boolean }[]; // list: tasks, crossed out when gone
  rungs?: string[]; // ladder: top to bottom; the bottom rung is the red one
};

const Headline: React.FC<{ lines: string[]; size: number }> = ({ lines, size }) => (
  <div>
    {lines.map((l, i) => <Big key={i} size={size} style={i === lines.length - 1 ? { color: t.accent2 } : undefined}>{l}</Big>)}
  </div>
);

// Long headlines get smaller type so they still fit beside the picture.
const headSize = (lines: string[], max: number) => Math.min(max, Math.floor(560 / (Math.max(...lines.map((l) => l.length), 1) * 0.4)));

export const Thumbnail: React.FC<ThumbProps> = ({ variant, lines, value, label, tag, items, rungs }) => {
  const row = (head: React.ReactNode, pic: React.ReactNode) => (
    <Frame>
      <AbsoluteFill style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: "0 60px 0 70px", gap: 40 }}>
        {head}{pic}
      </AbsoluteFill>
    </Frame>
  );
  if (variant === "number") {
    const l = lines ?? ["Your job", "is next?"];
    return row(<Headline lines={l} size={headSize(l, 140)} />,
      <Win tag={tag ?? "stanford · aug 2026"} style={{ width: 560, flexShrink: 0, transform: "rotate(2deg)" }}>
        <div style={{ padding: "26px 30px 30px", textAlign: "center" }}>
          <div style={{ fontFamily: t.display, fontWeight: 700, fontSize: (value ?? "−19%").length > 5 ? 170 : 230, lineHeight: 0.95, color: t.accent,
            textShadow: `0 0 50px ${t.accent}77`, whiteSpace: "nowrap" }}>{value ?? "−19%"}</div>
          <div style={{ ...monoLabel(t, 20, "rgba(232,229,222,0.7)"), marginTop: 10 }}>{label ?? "young workers, ai-exposed jobs"}</div>
        </div>
      </Win>);
  }
  if (variant === "list") {
    const l = lines ?? ["AI takes", "these", "first"];
    const list = items ?? [{ text: "Draft the report", gone: true }, { text: "Check the invoices", gone: true }, { text: "Fix the spreadsheet", gone: true },
      { text: "Calm the angry client", gone: false }, { text: "Decide who to hire", gone: false }];
    return row(<Headline lines={l} size={headSize(l, 148)} />,
      <Win tag={tag ?? "your_job.todo"} style={{ width: 560, flexShrink: 0, transform: "rotate(1.5deg)" }}>
        <div style={{ padding: "18px 30px 24px", display: "flex", flexDirection: "column", gap: 14 }}>
          {list.slice(0, 6).map(({ text, gone }, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 18, fontFamily: t.body, fontWeight: 600, fontSize: 34,
              color: gone ? "rgba(232,229,222,0.45)" : t.text, whiteSpace: "nowrap" }}>
              <div style={{ width: 30, height: 30, flexShrink: 0, borderRadius: 4, border: `2px solid ${gone ? t.accent : "rgba(232,229,222,0.5)"}`,
                display: "flex", alignItems: "center", justifyContent: "center", color: t.accent, fontSize: 24, fontFamily: t.mono }}>{gone ? "✕" : ""}</div>
              <span style={{ textDecoration: gone ? `line-through ${t.accent} 4px` : "none", overflow: "hidden", textOverflow: "ellipsis" }}>{text}</span>
            </div>
          ))}
        </div>
      </Win>);
  }
  const l = lines ?? ["Which rung", "goes first?"];
  const r = rungs ?? ["Judgment calls", "Messy, vague work", "Long projects", "Clear, checkable tasks"];
  const gap = 520 / r.length;
  return row(<Headline lines={l} size={headSize(l, 132)} />,
    <div style={{ position: "relative", width: 400, height: 580, flexShrink: 0, marginRight: 50 }}>
      <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 10, background: "rgba(232,229,222,0.75)" }} />
      <div style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 10, background: "rgba(232,229,222,0.75)" }} />
      {r.map((text, i) => {
        const last = i === r.length - 1;
        return (
          <div key={i} style={{ position: "absolute", left: 10, right: 10, top: 40 + i * gap + (gap - 64) / 2, height: 64, display: "flex", alignItems: "center",
            justifyContent: "center", textAlign: "center", background: last ? `${t.accent}33` : "rgba(108,196,240,0.10)",
            border: last ? `3px dashed ${t.accent}` : "3px solid rgba(232,229,222,0.75)",
            ...monoLabel(t, 19, last ? t.accent : "rgba(232,229,222,0.85)"), fontWeight: 700, letterSpacing: 2 }}>{text}</div>
        );
      })}
    </div>);
};
