// Channel art in the Evidence look: the profile picture and the YouTube banner.
// Render with: npx remotion still src/index.ts ChannelIcon out/icon.png   (and ChannelBanner)
import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";
import { ICONS } from "./icons";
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
  variant: "number" | "list" | "ladder" | "curve" | "stat" | "hero";
  // hero: one huge picture on the right (pic: "lock" = a cracked padlock, "phone" = a scam text, "photo" = src,
  // a licensed photo in public/), and one or two huge lines on the left (lines; the last is red, or `value` alone).
  pic?: "lock" | "phone" | "photo";
  src?: string;
  lines?: string[];
  stamp?: string; // hero phone: the red stamp over the message (default SCAM)
  value?: string; // number: the big red figure, e.g. "−19%"
  label?: string; // number: the line under it
  tag?: string; // the window's title bar
  items?: { text: string; gone: boolean }[]; // list: tasks, crossed out when gone
  rungs?: string[]; // ladder: top to bottom; the bottom rung is the red one
  // curve / stat: one huge word or number (value), up to 3 short words under it (lines), a small source line (tag)
};

// The bold layouts (after the niche's top thumbnails): one huge red figure that reads at phone size,
// a few words, and one glowing picture. Nothing small that needs reading.
const Glow: React.FC<{ d: string; color: string; w: number; o?: number }> = ({ d, color, w, o = 1 }) => (
  <g opacity={o}>
    <path d={d} fill="none" stroke={color} strokeWidth={w * 4} strokeLinecap="round" opacity={0.18} filter="url(#blur)" />
    <path d={d} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" />
  </g>
);

const Rising: React.FC = () => {
  // Exponential curves, like the time-horizon chart: the top one is the red "now".
  const curve = (k: number, lift: number) => {
    const pts: string[] = [];
    for (let i = 0; i <= 40; i++) {
      const x = 20 + i * 15;
      const top = 40 + (1 - 1 / k) * 260; // the red curve climbs highest
      const y = 520 - lift - (480 - lift - top) * (Math.exp(i / 8) - 1) / (Math.exp(5) - 1);
      pts.push(`${i ? "L" : "M"}${x},${y.toFixed(1)}`);
    }
    return pts.join(" ");
  };
  return (
    <svg width={640} height={560} viewBox="0 0 640 560" style={{ overflow: "visible" }}>
      <defs><filter id="blur"><feGaussianBlur stdDeviation="10" /></filter></defs>
      {[140, 280, 420].map((y) => <line key={y} x1={20} x2={620} y1={y} y2={y} stroke="rgba(232,229,222,0.08)" strokeWidth={2} />)}
      <line x1={20} x2={620} y1={520} y2={520} stroke="rgba(232,229,222,0.35)" strokeWidth={3} />
      <Glow d={curve(1.6, 0)} color={t.accent2} w={7} o={0.35} />
      <Glow d={curve(1.35, 12)} color={t.accent2} w={7} o={0.6} />
      <Glow d={curve(1.15, 24)} color={t.accent2} w={8} />
      <Glow d={curve(1.0, 36)} color={t.accent} w={10} />
    </svg>
  );
};

const Headline: React.FC<{ lines: string[]; size: number }> = ({ lines, size }) => (
  <div>
    {lines.map((l, i) => <Big key={i} size={size} style={i === lines.length - 1 ? { color: t.accent2 } : undefined}>{l}</Big>)}
  </div>
);

// Long headlines get smaller type so they still fit beside the picture.
const headSize = (lines: string[], max: number) => Math.min(max, Math.floor(560 / (Math.max(...lines.map((l) => l.length), 1) * 0.4)));

const CrackedLock: React.FC = () => (
  <svg width={620} height={660} viewBox="0 0 24 26" style={{ overflow: "visible" }}>
    <defs>
      <filter id="lockglow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="0.9" /></filter>
      <filter id="crackglow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="0.35" /></filter>
    </defs>
    <g fill="none" strokeLinecap="round" strokeLinejoin="round" transform="translate(0,1)">
      <g stroke={t.accent2} strokeWidth={1.1} opacity={0.35} filter="url(#lockglow)" dangerouslySetInnerHTML={{ __html: ICONS.lock }} />
      <g stroke={t.accent2} strokeWidth={0.9} dangerouslySetInnerHTML={{ __html: ICONS.lock }} />
      {/* the crack: a jagged red line through the body, with a glow */}
      <path d="M12.6 11 L11.2 13.6 L13.1 15.2 L11.4 17.8 L12.9 19.4 L12.1 22" stroke={t.accent} strokeWidth={1.4} opacity={0.5} filter="url(#crackglow)" />
      <path d="M12.6 11 L11.2 13.6 L13.1 15.2 L11.4 17.8 L12.9 19.4 L12.1 22" stroke={t.accent} strokeWidth={0.55} />
      <path d="M13.1 15.2 L15.2 16.1 M11.4 17.8 L9.3 18.4" stroke={t.accent} strokeWidth={0.35} />
    </g>
  </svg>
);

const ScamPhone: React.FC<{ text: string; stamp?: string }> = ({ text, stamp = "SCAM" }) => (
  <div style={{ position: "relative", width: 380, height: 640, borderRadius: 56, border: "4px solid rgba(232,229,222,0.35)", background: "rgba(21,23,26,0.97)",
    boxShadow: `0 40px 100px rgba(0,0,0,0.8), 0 0 80px ${t.accent2}22`, padding: "80px 26px", transform: "rotate(6deg) scale(0.86)" }}>
    <div style={{ background: "rgba(232,229,222,0.14)", borderRadius: "26px 26px 26px 6px", padding: "22px 24px", fontFamily: t.body, fontWeight: 600,
      fontSize: 34, lineHeight: 1.3, color: t.text }}>{text}</div>
    <div style={{ position: "absolute", left: 30, top: 330, transform: "rotate(-14deg)", border: `9px solid ${t.accent}`, borderRadius: 14,
      padding: "6px 30px 0", background: "rgba(14,16,18,0.6)", boxShadow: `0 0 50px ${t.accent}66` }}>
      <div style={{ fontFamily: t.display, fontWeight: 700, fontSize: 130, color: t.accent, letterSpacing: 6, lineHeight: 1 }}>{stamp}</div>
    </div>
  </div>
);

export const Thumbnail: React.FC<ThumbProps> = ({ variant, lines, value, label, tag, items, rungs, pic, src, stamp }) => {
  if (variant === "hero") {
    // After the niche's best performers (Dec 8): one big picture, two to four huge words, nothing small.
    const words = lines ?? [];
    const longest = Math.max(...words.map((w) => w.length), (value ?? "").length, 1);
    const size = Math.min(230, Math.floor(1320 / longest));
    return (
      <Frame>
        <AbsoluteFill style={{ background: `radial-gradient(circle at 74% 50%, ${pic === "photo" ? "transparent" : (pic === "phone" ? "rgba(229,72,77,0.20)" : "rgba(108,196,240,0.22)")}, transparent 45%)` }} />
        <AbsoluteFill style={{ left: "auto", right: 0, width: 640, alignItems: "center", justifyContent: "center" }}>
          {pic === "phone" ? <ScamPhone text={label ?? "URGENT: tap to upgrade your bank's encryption"} stamp={stamp} /> : null}
          {pic === "lock" || !pic ? <CrackedLock /> : null}
          {pic === "photo" && src ? (
            <AbsoluteFill style={{ clipPath: "polygon(18% 0, 100% 0, 100% 100%, 0 100%)" }}>
              <Img src={staticFile(src)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              <AbsoluteFill style={{ background: "linear-gradient(90deg, rgba(14,16,18,0.55), transparent 40%)" }} />
            </AbsoluteFill>
          ) : null}
        </AbsoluteFill>
        <AbsoluteFill style={{ width: 700, justifyContent: "center", padding: "0 0 0 70px" }}>
          {value ? <div style={{ fontFamily: t.display, fontWeight: 700, fontSize: Math.min(300, Math.floor(1100 / value.length)), lineHeight: 0.86,
            color: t.accent, textShadow: `0 0 70px ${t.accent}77`, whiteSpace: "nowrap" }}>{value}</div> : null}
          {words.map((w, i) => (
            <Big key={i} size={value ? Math.min(110, size) : size}
              style={{ whiteSpace: "nowrap", color: !value && i === words.length - 1 ? t.accent : t.text,
                textShadow: !value && i === words.length - 1 ? `0 0 60px ${t.accent}66, 0 6px 30px rgba(0,0,0,0.8)` : undefined }}>{w}</Big>
          ))}
        </AbsoluteFill>
      </Frame>
    );
  }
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
          {/* A long figure ("21 MILLION") goes on two lines, each sized to fit the window (JD, Dec 17: it was cut off). */}
          {(value ?? "−19%").split(" ").map((part, i) => (
            <div key={i} style={{ fontFamily: t.display, fontWeight: 700, fontSize: Math.min(230, Math.floor(480 / (part.length * 0.5))), lineHeight: 0.92,
              color: t.accent, textShadow: `0 0 50px ${t.accent}77`, whiteSpace: "nowrap" }}>{part}</div>
          ))}
          <div style={{ ...monoLabel(t, 20, "rgba(232,229,222,0.7)"), marginTop: 10 }}>{label ?? "young workers, ai-exposed jobs"}</div>
        </div>
      </Win>);
  }
  if (variant === "curve" || variant === "stat") {
    const words = lines ?? (variant === "curve" ? ["AI's clock", "is speeding up"] : ["fewer young", "workers"]);
    const big = value ?? (variant === "curve" ? "12 HRS." : "−19%");
    return (
      <Frame>
        <AbsoluteFill style={{ padding: "70px 0 0 80px" }}>
          <div style={{ fontFamily: t.display, fontWeight: 700, fontSize: big.length > 6 ? 230 : 290, lineHeight: 0.86, color: t.accent,
            textShadow: `0 0 60px ${t.accent}66`, whiteSpace: "nowrap" }}>{big}</div>
          <div style={{ marginTop: 26 }}>
            {words.map((w, i) => <Big key={i} size={96} style={i === words.length - 1 ? { color: t.accent2 } : undefined}>{w}</Big>)}
          </div>
          {tag ? <div style={{ ...monoLabel(t, 22, "rgba(232,229,222,0.55)"), marginTop: 22 }}>{tag}</div> : null}
        </AbsoluteFill>
        <AbsoluteFill style={{ left: "auto", right: 40, top: 110, width: 640 }}>
          {variant === "curve" ? <Rising /> : (
            <svg width={600} height={540} viewBox="0 0 600 540" style={{ transform: "translate(150px, 60px) scale(0.78)", transformOrigin: "top left" }}>
              <defs><filter id="blur"><feGaussianBlur stdDeviation="10" /></filter></defs>
              {[0, 1, 2, 3, 4].map((i) => {
                const h = i === 4 ? 210 : 380 + i * 12;
                const x = 40 + i * 112;
                const red = i === 4;
                return (
                  <g key={i}>
                    {red ? <rect x={x - 10} y={500 - h - 10} width={92} height={h + 10} fill={t.accent} opacity={0.25} filter="url(#blur)" /> : null}
                    <rect x={x} y={500 - h} width={72} height={h} rx={6} fill={red ? t.accent : "rgba(108,196,240,0.75)"} />
                  </g>
                );
              })}
              <line x1={20} x2={590} y1={500} y2={500} stroke="rgba(232,229,222,0.35)" strokeWidth={3} />
            </svg>
          )}
        </AbsoluteFill>
      </Frame>
    );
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
