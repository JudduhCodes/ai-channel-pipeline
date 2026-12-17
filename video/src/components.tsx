import React from "react";
import {
  AbsoluteFill, Audio, Easing, interpolate, OffthreadVideo, random, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig,
} from "remotion";
import { SERIF, Theme, useTheme } from "./theme";
import type { Caption, ChartSpec, DemoResult, DemoTask } from "./types";

const ease = Easing.bezier(0.16, 1, 0.3, 1);
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const useEnter = (delay = 0) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping: 200 }, durationInFrames: Math.round(fps * 0.6) });
};

// Fade in at the start and out at the end of a Sequence of `frames` length.
export const useInOut = (frames: number, fade = 12) => {
  const frame = useCurrentFrame();
  return interpolate(frame, [0, fade, Math.max(fade + 1, frames - fade), frames], [0, 1, 1, 0], clamp);
};

// ---------- sound effects ----------
// Soft interface sounds in video/public/sfx (made by tools/make_sfx.py), each timed to an animation.
// `sfx` in scenes.json scales them all; 0 turns them off.

const SfxLevel = React.createContext(0);
export const SfxProvider = SfxLevel.Provider;

export const Sfx: React.FC<{ name: string; at?: number; volume?: number; frames?: number; loop?: boolean }> = ({
  name, at = 0, volume = 1, frames, loop,
}) => {
  const level = React.useContext(SfxLevel);
  if (!level || (frames !== undefined && frames < 1)) return null;
  return (
    <Sequence from={Math.max(0, Math.round(at))} durationInFrames={frames ? Math.round(frames) : undefined} layout="none">
      <Audio src={staticFile(`sfx/${name}.wav`)} volume={Math.min(1, volume * level)} loop={loop} />
    </Sequence>
  );
};

// Key presses for as long as some text is typing out.
const TypingSfx: React.FC<{ from: number; to: number; volume?: number }> = ({ from, to, volume = 0.5 }) =>
  <Sfx name="typing" at={from} frames={to - from} volume={volume} loop />;

const headline = (t: Theme, size: number): React.CSSProperties => ({
  fontFamily: t.display, fontWeight: t.displayWeight, fontSize: size, color: t.text,
  textTransform: t.upper ? "uppercase" : "none", letterSpacing: t.tracking, lineHeight: 1.08,
});

// ---------- backgrounds ----------

const NOISE = (opacity: number, freq = 0.9) =>
  `url("data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${opacity} 0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`,
  )}")`;

const CROSS = `url("data:image/svg+xml;utf8,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='384' height='384'><path d='M12 4v16M4 12h16' stroke='rgba(255,255,255,0.2)' stroke-width='1.5'/></svg>",
)}")`;

// Thin corner brackets, like a camera viewfinder.
export const Brackets: React.FC<{ inset?: number; size?: number; color?: string; p?: number }> = ({ inset = 0, size = 34, color, p = 1 }) => {
  const c = color ?? "rgba(255,255,255,0.35)";
  const s = size * p;
  const corner = (pos: React.CSSProperties, b: React.CSSProperties) => (
    <div style={{ position: "absolute", width: s, height: s, ...pos, ...b }} />
  );
  const line = `2px solid ${c}`;
  return (
    <div style={{ position: "absolute", inset, pointerEvents: "none", opacity: p }}>
      {corner({ left: 0, top: 0 }, { borderLeft: line, borderTop: line })}
      {corner({ right: 0, top: 0 }, { borderRight: line, borderTop: line })}
      {corner({ left: 0, bottom: 0 }, { borderLeft: line, borderBottom: line })}
      {corner({ right: 0, bottom: 0 }, { borderRight: line, borderBottom: line })}
    </div>
  );
};

export const monoLabel = (t: Theme, size = 22, color?: string): React.CSSProperties => ({
  fontFamily: t.mono, fontSize: size, letterSpacing: size * 0.18, textTransform: "uppercase", color: color ?? t.muted, fontWeight: 500,
});

// The frame around the whole video in the evidence style: case number, current exhibit, a recording dot.
export const Hud: React.FC<{ chapter?: { number: number; title: string }; channel: string }> = ({ chapter, channel }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  if (t.id !== "evidence") return null;
  const blink = Math.floor(frame / 24) % 2 === 0 ? 1 : 0.25;
  const where = chapter && chapter.number > 0 ? `${t.chapterLabel(chapter.number)} / ${chapter.title}` : "Case open";
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <Brackets inset={22} size={28} color="rgba(255,255,255,0.22)" />
      <div style={{ position: "absolute", left: 56, top: 44, display: "flex", alignItems: "center", gap: 14, ...monoLabel(t, 20, "rgba(232,229,222,0.7)") }}>
        <div style={{ width: 10, height: 10, borderRadius: 5, background: t.accent, opacity: blink, boxShadow: `0 0 10px ${t.accent}` }} />
        On record
      </div>
      <div style={{ position: "absolute", right: 56, top: 44, maxWidth: 1000, textAlign: "right", whiteSpace: "nowrap", overflow: "hidden",
        textOverflow: "ellipsis", ...monoLabel(t, 20, "rgba(232,229,222,0.45)") }}>{where}</div>
      <div style={{ position: "absolute", left: 56, bottom: 40, ...monoLabel(t, 18, "rgba(232,229,222,0.22)") }}>{/^tbd$/i.test(channel.trim()) ? "" : channel}</div>
    </AbsoluteFill>
  );
};

// A faint, fixed layer of light and dark grain over the whole frame. Smooth dark gradients (the glow, the
// vignette) otherwise show visible steps ("banding"), and YouTube's compression makes the steps worse.
const GRAIN = (color: string) =>
  `url("data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='256' height='256'><filter id='g'><feTurbulence type='fractalNoise' baseFrequency='1.1' numOctaves='2' seed='${color === "w" ? 3 : 9}' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 ${color === "w" ? 1 : 0}  0 0 0 0 ${color === "w" ? 1 : 0}  0 0 0 0 ${color === "w" ? 1 : 0}  0 0 0 1.6 -0.55'/></filter><rect width='100%' height='100%' filter='url(#g)'/></svg>`,
  )}")`;

export const Dither: React.FC = () => {
  const t = useTheme();
  if (!t.dark) return null;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <AbsoluteFill style={{ backgroundImage: GRAIN("w"), opacity: 0.035 }} />
      <AbsoluteFill style={{ backgroundImage: GRAIN("k"), opacity: 0.05 }} />
    </AbsoluteFill>
  );
};

export const Background: React.FC = () => {
  const t = useTheme();
  const frame = useCurrentFrame();
  if (t.texture === "paper") {
    return (
      <AbsoluteFill style={{ background: t.base }}>
        <AbsoluteFill style={{ backgroundImage: NOISE(0.22, 0.75), opacity: 0.9 }} />
        <AbsoluteFill style={{ backgroundImage: "repeating-linear-gradient(0deg, rgba(60,90,140,0.07) 0 2px, transparent 2px 54px)" }} />
        <div style={{ position: "absolute", left: 120, top: 0, bottom: 0, width: 2, background: "rgba(179,38,30,0.22)" }} />
        <AbsoluteFill style={{ background: "radial-gradient(ellipse at center, transparent 60%, rgba(80,60,30,0.14))" }} />
      </AbsoluteFill>
    );
  }
  if (t.texture === "newsprint") {
    return (
      <AbsoluteFill style={{ background: t.base }}>
        <AbsoluteFill style={{ backgroundImage: NOISE(0.12, 0.9) }} />
        <AbsoluteFill
          style={{
            backgroundImage: "radial-gradient(rgba(0,0,0,0.16) 1.4px, transparent 1.6px)",
            backgroundSize: "9px 9px",
            maskImage: "linear-gradient(135deg, transparent 55%, black 100%)",
            WebkitMaskImage: "linear-gradient(135deg, transparent 55%, black 100%)",
          }}
        />
        <div style={{ position: "absolute", left: 80, right: 80, top: 56, height: 6, background: t.ink }} />
        <div style={{ position: "absolute", left: 80, right: 80, top: 68, height: 2, background: t.ink }} />
      </AbsoluteFill>
    );
  }
  if (t.texture === "grid") {
    const flicker = 0.85 + 0.15 * random(`f${Math.floor(frame / 3)}`);
    return (
      <AbsoluteFill style={{ background: t.base }}>
        <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 35%, rgba(108,196,240,0.07), transparent 60%)" }} />
        <AbsoluteFill style={{ backgroundImage:
          "linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)",
          backgroundSize: "96px 96px", backgroundPosition: "-1px -1px" }} />
        <AbsoluteFill style={{ backgroundImage: CROSS, backgroundSize: "384px 384px", backgroundPosition: "-12px -12px", opacity: 0.9 * flicker }} />
        <AbsoluteFill style={{ backgroundImage: NOISE(0.25, 0.9), opacity: 0.35 }} />
        <AbsoluteFill style={{ background: "radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.55))" }} />
      </AbsoluteFill>
    );
  }
  if (t.texture === "grain") {
    const shift = Math.floor(random(`g${Math.floor(frame / 2)}`) * 300);
    return (
      <AbsoluteFill style={{ background: t.base }}>
        <AbsoluteFill style={{ background: "radial-gradient(ellipse at 70% 20%, rgba(200,240,49,0.08), transparent 55%)" }} />
        <AbsoluteFill style={{ backgroundImage: NOISE(0.35, 0.95), backgroundPosition: `${shift}px ${shift / 2}px`, opacity: 0.5 }} />
      </AbsoluteFill>
    );
  }
  const s = frame / 30;
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at ${30 + 10 * Math.sin(s / 9)}% ${30 + 8 * Math.cos(s / 11)}%, rgba(79,209,197,0.16), transparent 45%),
                     linear-gradient(160deg, ${t.base}, #13203A)`,
      }}
    />
  );
};

// ---------- captions ----------

// The sentence being read: big in the middle when nothing else is on screen,
// smaller at the bottom under a chart, quote or photo.
export const CaptionText: React.FC<{ caption: Caption; time: number; compact: boolean; overFootage?: boolean }> = ({
  caption, time, compact, overFootage,
}) => {
  const t = useTheme();
  const words = caption.words?.length ? caption.words : [{ start: caption.start, text: caption.text }];
  const enter = useEnter();
  const light = !t.dark && !(overFootage && t.footage !== "photo");
  const color = light ? t.text : "#F5F5F2";
  const font = t.captionFont === "display" ? t.display : t.body;
  const big = t.caption === "kinetic" ? 104 : t.captionFont === "display" ? 78 : 64;
  const size = compact ? 38 : big;
  const box: React.CSSProperties = compact
    ? light
      ? { background: "rgba(255,253,247,0.92)", padding: "14px 26px", boxShadow: "0 6px 20px rgba(0,0,0,0.12)" }
      : { background: "rgba(10,10,10,0.72)", padding: "14px 26px", borderRadius: t.radius }
    : {};
  return (
    <AbsoluteFill style={{ justifyContent: compact ? "flex-end" : "center", alignItems: compact ? "center" : "flex-start",
      padding: compact ? "0 220px 64px" : "0 200px" }}>
      <div style={{
        fontFamily: font, fontWeight: t.captionFont === "display" ? t.displayWeight : 600, fontSize: size,
        lineHeight: t.caption === "kinetic" ? 1.0 : 1.22, color, textAlign: compact ? "center" : "left",
        textTransform: t.caption === "kinetic" ? "uppercase" : "none",
        letterSpacing: t.caption === "kinetic" ? 1 : compact ? 0 : t.tracking / 2,
        opacity: enter, transform: `translateY(${(1 - enter) * 18}px)`, maxWidth: compact ? 1400 : 1450, ...box,
      }}>
        {words.map((w, i) => {
          const said = time >= w.start;
          const style: React.CSSProperties = {};
          if (t.caption === "dim") style.color = said ? color : light ? "rgba(0,0,0,0.3)" : "rgba(245,245,242,0.32)";
          if (t.caption === "highlighter" && said && !compact)
            style.background = `linear-gradient(transparent 52%, ${t.accent2} 52%, ${t.accent2} 90%, transparent 90%)`;
          if (t.caption === "highlighter" && !said) style.opacity = compact ? 0.45 : 0.4;
          if (t.caption === "underline") {
            style.opacity = said ? 1 : 0.28;
            const current = said && (i === words.length - 1 || time < words[i + 1].start);
            if (current && !compact) style.boxShadow = `inset 0 -10px 0 ${t.accent}`;
          }
          if (t.caption === "kinetic") {
            const current = !compact && words.length > 1 && said && (i === words.length - 1 || time < words[i + 1].start);
            style.color = said ? (current ? t.accent : color) : "rgba(242,242,238,0.18)";
          }
          return (
            <span key={i} style={style}>
              {w.text}
              {i < words.length - 1 ? " " : ""}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// ---------- chapter cards ----------

// The few seconds before the narration starts: the video's title, so the first line doesn't land cold.
export const IntroCard: React.FC<{ title: string; frames: number }> = ({ title, frames }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const enter = useEnter(10);
  const out = interpolate(frame, [frames - 12, frames], [1, 0], clamp);
  const label = "Case file opened";
  const typed = Math.floor(interpolate(frame, [4, 4 + label.length * 1.2], [0, label.length], clamp));
  if (t.id !== "evidence") {
    return (
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", opacity: enter * out, padding: "0 180px" }}>
        <div style={{ ...headline(t, 110), textAlign: "center" }}>{title}</div>
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", opacity: out }}>
      <Sfx name="intro" volume={0.45} />
      <TypingSfx from={4} to={4 + label.length * 1.2} volume={0.45} />
      <div style={{ position: "relative", padding: "70px 120px", maxWidth: 1500, textAlign: "center" }}>
        <Brackets size={46} color="rgba(108,196,240,0.6)" p={enter} />
        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 16, ...monoLabel(t, 28, t.muted) }}>
          <div style={{ width: 12, height: 12, borderRadius: 6, background: t.accent, boxShadow: `0 0 12px ${t.accent}` }} />
          {label.slice(0, typed)}
        </div>
        <div style={{ height: 1, background: "rgba(255,255,255,0.25)", margin: "30px auto 34px", width: `${80 * enter}%` }} />
        <div style={{ ...headline(t, 112), letterSpacing: 2, lineHeight: 1.05, opacity: enter, transform: `translateY(${(1 - enter) * 20}px)`,
          textShadow: "0 0 40px rgba(108,196,240,0.25)" }}>{title}</div>
      </div>
    </AbsoluteFill>
  );
};

// The last seconds of every video: "Case closed" and empty frames where YouTube's end screen
// (two videos and the subscribe button) sits, so the boxes never cover anything.
// Layout in 1920x1080: video slots 720x405 at (180,330) and (1020,330); subscribe circle 200px centred at (960,880).
export const OutroCard: React.FC<{ frames: number }> = ({ frames }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const enter = useEnter(6);
  const left = useEnter(18);
  const right = useEnter(26);
  const sub = useEnter(36);
  const out = interpolate(frame, [frames - 20, frames], [1, 0], clamp);
  const label = "Case closed";
  const typed = Math.floor(interpolate(frame, [6, 6 + label.length * 1.5], [0, label.length], clamp));
  const slot = (x: number, p: number, tag: string) => (
    <div style={{ position: "absolute", left: x, top: 330, width: 720, height: 405, opacity: p,
      transform: `translateY(${(1 - p) * 24}px)` }}>
      <div style={{ position: "absolute", left: 0, top: -46, ...monoLabel(t, 20, t.muted) }}>{tag}</div>
      <div style={{ position: "absolute", inset: 0, borderRadius: 6, background: "rgba(21,23,26,0.6)",
        border: "1px solid rgba(255,255,255,0.08)" }} />
      <Brackets size={40} color="rgba(108,196,240,0.55)" p={p} />
    </div>
  );
  if (t.id !== "evidence") {
    return <AbsoluteFill style={{ opacity: enter * out }}>{slot(180, left, "Watch next")}{slot(1020, right, "Also on file")}</AbsoluteFill>;
  }
  return (
    <AbsoluteFill style={{ opacity: out }}>
      <Sfx name="chapter" volume={0.25} />
      <TypingSfx from={6} to={6 + label.length * 1.5} volume={0.4} />
      <Sfx name="whoosh" at={18} volume={0.3} />
      <Sfx name="whoosh" at={26} volume={0.3} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 150, textAlign: "center" }}>
        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 16, ...monoLabel(t, 30, t.accent) }}>
          <div style={{ width: 12, height: 12, borderRadius: 6, background: t.accent, boxShadow: `0 0 12px ${t.accent}` }} />
          {label.slice(0, typed)}
        </div>
        <div style={{ height: 1, background: "rgba(255,255,255,0.25)", margin: "26px auto 0", width: 520 * enter }} />
      </div>
      {slot(180, left, "Next exhibit")}
      {slot(1020, right, "Also on file")}
      <div style={{ position: "absolute", left: 860, top: 780, width: 200, height: 200, borderRadius: 100, opacity: sub,
        border: "2px solid rgba(108,196,240,0.55)", background: "rgba(21,23,26,0.6)", transform: `scale(${0.9 + 0.1 * sub})` }} />
      <div style={{ position: "absolute", left: 1090, top: 862, opacity: sub, ...monoLabel(t, 22, t.muted) }}>Subscribe for the next case</div>
    </AbsoluteFill>
  );
};

export const ChapterCard: React.FC<{ number: number; title: string; frames: number }> = ({ number, title, frames }) => {
  const t = useTheme();
  const op = useInOut(frames);
  const enter = useEnter();
  const late = useEnter(8);
  const label = t.chapterLabel(number);

  if (t.id === "casefile") {
    return (
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", opacity: op }}>
        <div style={{ position: "relative", width: 1300, height: 640, transform: `translateY(${(1 - enter) * 60}px) rotate(-1.2deg)` }}>
          <div style={{ position: "absolute", left: 0, top: 0, width: 380, height: 90, background: "#D9B878", borderRadius: "10px 10px 0 0" }} />
          <div style={{ position: "absolute", left: 0, top: 70, right: 0, bottom: 0, background: "#E3C58A",
            boxShadow: "0 20px 50px rgba(60,40,10,0.35)", backgroundImage: NOISE(0.18, 0.7) }} />
          <div style={{ position: "absolute", left: 36, top: 22, fontFamily: t.display, fontWeight: 700, fontSize: 34, letterSpacing: 4,
            textTransform: "uppercase", color: t.text }}>{label}</div>
          <div style={{ position: "absolute", left: 90, right: 90, top: 230, ...headline(t, 76) }}>{title}</div>
          <div style={{ position: "absolute", right: 90, bottom: 70, padding: "10px 26px", border: `5px solid ${t.accent}`,
            color: t.accent, fontFamily: t.display, fontWeight: 700, fontSize: 36, letterSpacing: 6,
            transform: `rotate(-8deg) scale(${1.6 - 0.6 * late})`, opacity: late * 0.85 }}>FILED</div>
        </div>
      </AbsoluteFill>
    );
  }
  if (t.id === "evidence") {
    const frame = useCurrentFrame();
    const typed = Math.floor(interpolate(frame, [4, 4 + label.length * 1.5], [0, label.length], clamp));
    return (
      <AbsoluteFill style={{ background: "rgba(10,11,13,0.9)", opacity: op, justifyContent: "center", alignItems: "center" }}>
        <Sfx name="chapter" volume={0.25} />
        <TypingSfx from={4} to={4 + label.length * 1.5} volume={0.4} />
        <div style={{ position: "relative", padding: "70px 120px", minWidth: 1100, textAlign: "center" }}>
          <Brackets size={46} color="rgba(108,196,240,0.6)" p={enter} />
          <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 16, ...monoLabel(t, 30, t.accent) }}>
            <div style={{ width: 12, height: 12, borderRadius: 6, background: t.accent, boxShadow: `0 0 12px ${t.accent}` }} />
            {label.slice(0, typed)}
          </div>
          <div style={{ height: 1, background: "rgba(255,255,255,0.25)", margin: "30px auto 34px", width: `${80 * late}%` }} />
          <div style={{ ...headline(t, 128), letterSpacing: 2, opacity: late, transform: `translateY(${(1 - late) * 20}px)`,
            textShadow: "0 0 40px rgba(108,196,240,0.25)" }}>{title}</div>
        </div>
      </AbsoluteFill>
    );
  }
  if (t.id === "newsprint") {
    return (
      <AbsoluteFill style={{ background: t.base, opacity: op, justifyContent: "center", padding: "0 180px" }}>
        <div style={{ fontFamily: t.body, fontWeight: 800, fontSize: 30, letterSpacing: 8, textTransform: "uppercase", color: t.accent, opacity: enter }}>{label}</div>
        <div style={{ height: 8, width: `${100 * late}%`, background: t.ink, margin: "28px 0 36px" }} />
        <div style={{ ...headline(t, 120), maxWidth: 1500, transform: `translateY(${(1 - enter) * 30}px)`, opacity: enter }}>{title}</div>
      </AbsoluteFill>
    );
  }
  if (t.id === "signal") {
    return (
      <AbsoluteFill style={{ background: t.base, opacity: op, justifyContent: "center", padding: "0 160px" }}>
        <div style={{ fontFamily: t.display, fontSize: 380, color: t.accent, lineHeight: 0.85, transform: `translateX(${(1 - enter) * -80}px)` }}>{label}</div>
        <div style={{ ...headline(t, 110), marginTop: 30, opacity: late, transform: `translateX(${(1 - late) * 60}px)` }}>{title}</div>
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", opacity: op, background: "rgba(11,18,32,0.85)" }}>
      <div style={{ fontFamily: t.body, color: t.accent, fontSize: 34, fontWeight: 600, letterSpacing: 8, textTransform: "uppercase" }}>{label}</div>
      <div style={{ width: 160 * late, height: 4, background: t.accent, margin: "26px 0" }} />
      <div style={{ ...headline(t, 84), textAlign: "center", maxWidth: 1500 }}>{title}</div>
    </AbsoluteFill>
  );
};

// ---------- panels, sources ----------

export const SourceTag: React.FC<{ text?: string; onPaper?: boolean }> = ({ text, onPaper }) => {
  const t = useTheme();
  if (!text) return null;
  if (t.id === "evidence") {
    return (
      <div style={{ position: "absolute", left: onPaper ? 90 : 64, bottom: 34, display: "flex", alignItems: "center", gap: 14, whiteSpace: "nowrap",
        ...monoLabel(t, 19, onPaper ? "#6E6A61" : "rgba(232,229,222,0.55)"), letterSpacing: 2 }}>
        <div style={{ width: 3, height: 30, background: t.accent2 }} />
        Source · {text}
      </div>
    );
  }
  return (
    <div style={{ position: "absolute", right: t.id === "casefile" ? 40 : 0, bottom: t.id === "casefile" ? 24 : 10, textAlign: "right",
      fontFamily: t.id === "casefile" ? t.display : t.body, fontSize: 24,
      color: t.muted, textTransform: t.id === "casefile" ? "uppercase" : "none", letterSpacing: t.id === "casefile" ? 1 : 0 }}>
      {t.id === "casefile" ? "Src: " : "Source: "}{text}
    </div>
  );
};

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32);

// A dark app window with a title bar, as in JD's reference.
const Window: React.FC<{ tag: string; file?: string; children: React.ReactNode; style?: React.CSSProperties; bodyStyle?: React.CSSProperties }> = ({
  tag, file, children, style, bodyStyle,
}) => {
  const t = useTheme();
  return (
    <div style={{ background: "rgba(21,23,26,0.94)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: t.radius,
      boxShadow: "0 30px 80px rgba(0,0,0,0.55)", display: "flex", flexDirection: "column", overflow: "hidden", ...style }}>
      <div style={{ height: 58, flexShrink: 0, display: "flex", alignItems: "center", padding: "0 26px", gap: 14,
        borderBottom: "1px solid rgba(255,255,255,0.08)", background: "rgba(255,255,255,0.02)" }}>
        <div style={{ width: 9, height: 9, borderRadius: 5, background: "#3DD68C" }} />
        <div style={{ ...monoLabel(t, 19, "rgba(232,229,222,0.8)"), letterSpacing: 1, textTransform: "lowercase" }}>{tag}</div>
        <div style={{ flex: 1 }} />
        {file ? <div style={{ fontFamily: t.mono, fontSize: 18, color: "rgba(232,229,222,0.3)" }}>{file}</div> : null}
        <div style={{ display: "flex", gap: 7, marginLeft: 14 }}>
          {[0, 1, 2].map((i) => <div key={i} style={{ width: 11, height: 11, borderRadius: 6, border: "1.5px solid rgba(255,255,255,0.25)" }} />)}
        </div>
      </div>
      <div style={{ flex: 1, minHeight: 0, position: "relative", display: "flex", flexDirection: "column", padding: "48px 64px", ...bodyStyle }}>{children}</div>
    </div>
  );
};

const Panel: React.FC<{ children: React.ReactNode; frames: number; tag?: string; file?: string }> = ({ children, frames, tag, file }) => {
  const t = useTheme();
  const op = useInOut(frames);
  const enter = useEnter();
  if (t.id === "evidence") {
    return (
      <AbsoluteFill style={{ padding: "120px 170px 250px", opacity: op }}>
        <Sfx name="whoosh" volume={0.5} />
        <div style={{ flex: 1, display: "flex", position: "relative", transform: `translateY(${(1 - enter) * 30}px) scale(${0.98 + 0.02 * enter})` }}>
          <Window tag={tag ?? "exhibit"} file={file} style={{ flex: 1 }}>{children}</Window>
        </div>
      </AbsoluteFill>
    );
  }
  const sheet: React.CSSProperties = t.id === "casefile"
    ? { background: "#FBF8F0", boxShadow: "0 18px 40px rgba(60,40,10,0.25)", padding: "60px 70px 90px", transform: `rotate(${-0.6 + 0.6 * enter}deg)` }
    : t.id === "newsprint"
      ? { borderTop: `8px solid ${t.ink}`, paddingTop: 30 }
      : {};
  return (
    <AbsoluteFill style={{ padding: t.id === "casefile" ? "80px 150px 200px" : "110px 140px 230px", opacity: op }}>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", position: "relative",
        transform: `translateY(${(1 - enter) * 24}px)`, ...sheet }}>{children}</div>
    </AbsoluteFill>
  );
};

// ---------- quotes ----------

export const QuoteCard: React.FC<{ speaker: string; role?: string; text: string; source?: string; frames: number }> = ({
  speaker, role, text, source, frames,
}) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const shown = Math.floor(interpolate(frame, [8, Math.min(frames * 0.6, 8 + text.length * 1.1)], [0, text.length], clamp));
  const enter = useEnter(4);
  const stamp = useEnter(Math.min(frames * 0.6, 8 + text.length * 1.1));
  if (t.id === "evidence") {
    const op = useInOut(frames);
    const paper = "#D6D0C2";
    const inkC = "#24231F";
    return (
      <AbsoluteFill style={{ padding: "110px 0 240px", alignItems: "center", opacity: op }}>
        <Sfx name="whoosh" volume={0.45} />
        <TypingSfx from={8} to={Math.min(frames * 0.6, 8 + text.length * 1.1)} volume={0.35} />
        <Sfx name="thud" at={Math.min(frames * 0.6, 8 + text.length * 1.1)} volume={0.3} />
        <div style={{ position: "relative", width: 1380, flex: 1, background: `radial-gradient(ellipse at 30% 20%, #E2DDD1, ${paper} 70%)`,
          boxShadow: "0 40px 90px rgba(0,0,0,0.6)", padding: "56px 90px", display: "flex", flexDirection: "column",
          transform: `translateY(${(1 - enter) * 40}px)` }}>
          <AbsoluteFill style={{ backgroundImage: NOISE(0.18, 0.8), opacity: 0.6 }} />
          <div style={{ ...monoLabel(t, 20, "#77736A") }}>Transcript / on the record</div>
          <div style={{ height: 1, background: "rgba(0,0,0,0.18)", margin: "18px 0 0" }} />
          <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center" }}>
            <div style={{ fontFamily: t.mono, fontWeight: 500, fontSize: 54, lineHeight: 1.35, color: inkC, maxWidth: 1180 }}>
              <span>“{text.slice(0, shown)}</span>
              <span style={{ opacity: 0 }}>{text.slice(shown)}</span>
              <span style={{ opacity: shown >= text.length ? 1 : 0 }}>”</span>
            </div>
            <div style={{ height: 1, background: "rgba(0,0,0,0.18)", margin: "40px 0 22px", width: 420 * enter }} />
            <div style={{ ...monoLabel(t, 28, inkC), fontWeight: 700, opacity: enter }}>{speaker}</div>
            {role ? <div style={{ ...monoLabel(t, 22, "#6E6A61"), marginTop: 8, opacity: enter }}>{role}</div> : null}
          </div>
          <div style={{ position: "absolute", right: 70, top: 44, padding: "6px 18px", border: `4px solid ${t.accent}`, color: t.accent,
            fontFamily: t.mono, fontWeight: 700, fontSize: 26, letterSpacing: 5, transform: `rotate(6deg) scale(${1.6 - 0.6 * stamp})`,
            opacity: stamp * 0.85 }}>VERIFIED</div>
          <SourceTag text={source} onPaper />
        </div>
      </AbsoluteFill>
    );
  }
  const font = t.id === "casefile" ? t.mono : t.id === "signal" ? t.display : t.display;
  const size = t.id === "signal" ? 92 : t.id === "newsprint" ? 78 : 58;
  return (
    <Panel frames={frames}>
      <div style={{ display: "flex", flex: 1, alignItems: "center", gap: 60 }}>
        {t.id === "newsprint" ? (
          <div style={{ fontFamily: t.display, fontWeight: 900, fontSize: 360, color: t.accent, lineHeight: 0.7, alignSelf: "flex-start", marginTop: 60 }}>“</div>
        ) : (
          <div style={{ width: 10, alignSelf: "stretch", background: t.accent, transform: `scaleY(${enter})` }} />
        )}
        <div>
          <div style={{ fontFamily: font, fontWeight: t.id === "casefile" ? 400 : t.displayWeight, fontSize: size, color: t.text,
            lineHeight: t.id === "signal" ? 1.02 : 1.3, maxWidth: 1400, textTransform: t.id === "signal" ? "uppercase" : "none",
            fontStyle: t.id === "newsprint" ? "italic" : "normal" }}>
            <span>{t.id === "newsprint" ? "" : "“"}{text.slice(0, shown)}</span>
            <span style={{ opacity: 0 }}>{text.slice(shown)}</span>
            <span style={{ opacity: shown >= text.length && t.id !== "newsprint" ? 1 : 0 }}>”</span>
          </div>
          <div style={{ fontFamily: t.body, marginTop: 40, fontSize: 36, color: t.id === "signal" ? t.accent : t.text, fontWeight: 700,
            opacity: enter, textTransform: t.id === "casefile" ? "uppercase" : "none", letterSpacing: t.id === "casefile" ? 2 : 0 }}>
            {t.id === "newsprint" ? "— " : ""}{speaker}
          </div>
          {role ? <div style={{ fontFamily: t.body, fontSize: 30, color: t.muted, marginTop: 8, opacity: enter }}>{role}</div> : null}
        </div>
      </div>
      {t.id === "casefile" ? (
        <div style={{ position: "absolute", right: 70, top: 50, padding: "8px 22px", border: `5px solid ${t.accent}`, color: t.accent,
          fontFamily: t.display, fontWeight: 700, fontSize: 34, letterSpacing: 6, transform: `rotate(7deg) scale(${1.6 - 0.6 * stamp})`,
          opacity: stamp * 0.85 }}>ON RECORD</div>
      ) : null}
      <SourceTag text={source} />
    </Panel>
  );
};

// ---------- news clippings ----------

// A headline cut from a news page and laid on the desk: real outlet, real headline, real date, with the
// phrase that matters swept with a marker. Rebuilt in our look, not a screenshot, so it's always readable.
export const ArticleCard: React.FC<{ outlet: string; headline: string; date?: string; highlight?: string; source?: string; frames: number }> = ({
  outlet, headline, date, highlight, source, frames,
}) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const op = useInOut(frames);
  const enter = useEnter(2);
  const markAt = Math.min(frames * 0.45, 30);
  const mark = interpolate(frame, [markAt, markAt + 14], [0, 1], { ...clamp, easing: ease });
  const ink = "#24231F";
  const i = highlight ? headline.toLowerCase().indexOf(highlight.toLowerCase()) : -1;
  const before = i >= 0 ? headline.slice(0, i) : headline;
  const hit = i >= 0 ? headline.slice(i, i + highlight!.length) : "";
  const after = i >= 0 ? headline.slice(i + highlight!.length) : "";
  const size = headline.length > 90 ? 64 : headline.length > 55 ? 76 : 88;
  // A torn bottom edge, the same every time.
  const teeth = Array.from({ length: 41 }, (_, k) => `${100 - (k / 40) * 100}% ${96 + random(`tear${k}`) * 4}%`).join(", ");
  return (
    <AbsoluteFill style={{ padding: "120px 0 250px", alignItems: "center", justifyContent: "center", opacity: op }}>
      <Sfx name="whoosh" volume={0.45} />
      {hit ? <Sfx name="highlight" at={markAt} volume={0.3} /> : null}
      <div style={{ position: "relative", width: 1360, transform: `translateY(${(1 - enter) * 40}px) rotate(${-1.2 + 0.4 * enter}deg)`,
        filter: "drop-shadow(0 40px 60px rgba(0,0,0,0.6))" }}>
        <div style={{ position: "relative", background: "radial-gradient(ellipse at 30% 20%, #E2DDD1, #D6D0C2 70%)", padding: "48px 80px 90px",
          clipPath: `polygon(0 0, 100% 0, ${teeth})` }}>
          <AbsoluteFill style={{ backgroundImage: NOISE(0.2, 0.8), opacity: 0.6 }} />
          <div style={{ position: "relative", display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 40 }}>
            <div style={{ fontFamily: SERIF, fontWeight: 900, fontSize: 46, color: ink, letterSpacing: 0.5 }}>{outlet}</div>
            {date ? <div style={{ ...monoLabel(t, 22, "#5E5A52"), letterSpacing: 3 }}>{date}</div> : null}
          </div>
          <div style={{ position: "relative", borderTop: `3px solid ${ink}`, borderBottom: `1px solid ${ink}`, height: 5, margin: "16px 0 34px", opacity: 0.8 }} />
          <div style={{ position: "relative", fontFamily: SERIF, fontWeight: 700, fontSize: size, lineHeight: 1.12, color: ink, textWrap: "balance" } as React.CSSProperties}>
            {before}
            {hit ? (
              <span style={{ backgroundImage: `linear-gradient(transparent 52%, ${t.accent}66 52%, ${t.accent}66 94%, transparent 94%)`,
                backgroundRepeat: "no-repeat", backgroundSize: `${mark * 100}% 100%`, boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone" }}>{hit}</span>
            ) : null}
            {after}
          </div>
        </div>
        <SourceTag text={source} onPaper />
      </div>
    </AbsoluteFill>
  );
};

// ---------- charts ----------

// `target` is the final value, so a number that ends whole never shows decimals mid-animation.
const fmt = (v: number, spec: ChartSpec, target: number = v) => {
  const digits = Math.abs(target) >= 100 || Number.isInteger(target) ? 0 : 1;
  return `${spec.value_prefix ?? ""}${v.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits })}${spec.value_suffix ?? ""}`;
};

const ChartHeader: React.FC<{ spec: ChartSpec }> = ({ spec }) => {
  const t = useTheme();
  if (t.id === "evidence") {
    return (
      <div style={{ marginBottom: 44 }}>
        <div style={{ ...headline(t, 70), letterSpacing: 1.5 }}>{spec.title}</div>
        {spec.subtitle ? <div style={{ ...monoLabel(t, 22), marginTop: 12 }}>{spec.subtitle}</div> : null}
      </div>
    );
  }
  return (
    <div style={{ marginBottom: 50 }}>
      <div style={headline(t, t.id === "signal" ? 84 : 58)}>{spec.title}</div>
      {spec.subtitle ? <div style={{ fontFamily: t.body, fontSize: 32, color: t.muted, marginTop: 10 }}>{spec.subtitle}</div> : null}
    </div>
  );
};

const numberStyle = (t: Theme, size: number, hi: boolean): React.CSSProperties => ({
  fontFamily: t.id === "newsprint" ? t.display : t.id === "casefile" ? t.display : t.display,
  fontWeight: t.id === "signal" ? 400 : t.id === "evidence" ? 700 : 800, fontSize: size, color: hi ? t.accent : t.text,
  letterSpacing: t.id === "signal" || t.id === "evidence" ? 0 : -2,
  ...(t.id === "evidence" && hi ? { textShadow: `0 0 30px ${t.accent}66` } : {}),
});

const BarChart: React.FC<{ spec: ChartSpec }> = ({ spec }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const max = Math.max(...spec.values.map(Math.abs), 1);
  const n = spec.values.length;
  // The evidence window has less room, so long charts get thinner rows instead of spilling out.
  // Room left in the window depends on how many lines the subtitle takes.
  const sub = spec.subtitle ? (spec.subtitle.length > 80 ? 90 : 45) : 0;
  const rowH = Math.min(110, (t.id === "evidence" ? 430 - sub : 520) / Math.max(n, 1));
  if (t.id === "evidence") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: rowH * 0.3, borderLeft: "1px solid rgba(255,255,255,0.25)", paddingLeft: 0, marginLeft: 420 }}>
        {spec.values.map((_, i) => <Sfx key={`s${i}`} name="blip" at={10 + i * 6} volume={0.25} />)}
        {spec.highlight != null && spec.highlight >= 0 && spec.highlight < n ? <Sfx name="thud" at={34 + spec.highlight * 6} volume={0.28} /> : null}
        {spec.values.map((v, i) => {
          const p = interpolate(frame, [10 + i * 6, 40 + i * 6], [0, 1], { ...clamp, easing: ease });
          const hi = spec.highlight === i;
          const c = hi ? t.accent : t.accent2;
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", height: rowH * 0.72, position: "relative" }}>
              <div style={{ position: "absolute", right: "100%", width: 400, paddingRight: 28, textAlign: "right",
                ...monoLabel(t, Math.min(22, rowH * 0.42), hi ? t.text : t.muted), letterSpacing: 1.5, lineHeight: 1.2,
                whiteSpace: rowH < 60 ? "nowrap" : "normal", overflow: "hidden", textOverflow: "ellipsis" }}>{spec.labels[i]}</div>
              <div style={{ height: rowH * 0.62, width: `${(Math.abs(v) / max) * 74 * p}%`, minWidth: 3,
                background: `linear-gradient(90deg, ${c}22, ${c}88)`, borderRight: `3px solid ${c}`,
                boxShadow: hi ? `0 0 30px ${c}44` : undefined }} />
              <div style={{ ...numberStyle(t, Math.min(52, rowH * 0.75), hi), color: hi ? t.accent : t.text, marginLeft: 24, opacity: p }}>{fmt(v * p, spec, v)}</div>
            </div>
          );
        })}
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: rowH * 0.28 }}>
      {spec.values.map((v, i) => {
        const p = interpolate(frame, [10 + i * 6, 40 + i * 6], [0, 1], { ...clamp, easing: ease });
        const hi = spec.highlight === i;
        const barColor = hi ? t.accent : t.id === "signal" ? "#3A3A36" : t.ink;
        return (
          <div key={i} style={{ display: "flex", alignItems: "center", height: rowH * 0.72 }}>
            <div style={{ fontFamily: t.body, width: 520, fontSize: 32, color: hi ? t.text : t.muted, fontWeight: hi ? 700 : 400, paddingRight: 30, textAlign: "right" }}>
              {spec.labels[i]}
            </div>
            <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 24 }}>
              <div style={{ height: rowH * 0.6, width: `${(Math.abs(v) / max) * 78 * p}%`, minWidth: 4, background: barColor, borderRadius: t.radius,
                backgroundImage: t.id === "casefile" && !hi ? "repeating-linear-gradient(45deg, transparent 0 8px, rgba(255,255,255,0.12) 8px 10px)" : undefined }} />
              <div style={{ ...numberStyle(t, 40, false), opacity: p }}>{fmt(v * p, spec, v)}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

const BigNumber: React.FC<{ spec: ChartSpec }> = ({ spec }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const p = interpolate(frame, [6, 50], [0, 1], { ...clamp, easing: ease });
  const circle = interpolate(frame, [40, 62], [0, 1], clamp);
  const v = spec.values[0] ?? 0;
  if (t.id === "evidence") {
    const enter = useEnter(2);
    return (
      <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center" }}>
        <Sfx name="count" at={6} volume={0.45} />
        <div style={{ ...monoLabel(t, 22), marginBottom: 20 }}>{spec.title}</div>
        <div style={{ position: "relative", padding: "6px 60px" }}>
          <Brackets size={36} color="rgba(108,196,240,0.55)" p={enter} />
          <div style={{ ...numberStyle(t, 250, false), color: t.accent2, lineHeight: 1, textShadow: "0 0 50px rgba(108,196,240,0.45)" }}>{fmt(v * p, spec, v)}</div>
        </div>
        <div style={{ fontFamily: t.body, fontSize: 44, color: t.text, fontWeight: 500, textAlign: "center", maxWidth: 1300, marginTop: 34, opacity: circle }}>
          {spec.labels[0] ?? spec.title}
        </div>
      </div>
    );
  }
  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: t.id === "newsprint" ? "flex-start" : "center" }}>
      <div style={{ position: "relative" }}>
        <div style={{ ...numberStyle(t, t.id === "signal" ? 300 : 230, true), color: t.id === "casefile" ? t.text : t.accent }}>{fmt(v * p, spec, v)}</div>
        {t.id === "casefile" ? (
          <svg style={{ position: "absolute", left: -40, top: -20, overflow: "visible" }} width="1200" height="320">
            <ellipse cx="600" cy="150" rx="620" ry="150" fill="none" stroke={t.accent} strokeWidth="7"
              strokeDasharray="2600" strokeDashoffset={2600 * (1 - circle)} transform="rotate(-2 600 150)" />
          </svg>
        ) : null}
      </div>
      <div style={{ fontFamily: t.body, fontSize: 52, color: t.text, fontWeight: 600, textAlign: t.id === "newsprint" ? "left" : "center", maxWidth: 1400, marginTop: 20 }}>
        {spec.labels[0] ?? spec.title}
      </div>
    </div>
  );
};

const Comparison: React.FC<{ spec: ChartSpec }> = ({ spec }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  return (
    <div style={{ flex: 1, display: "flex", justifyContent: "space-around", alignItems: "center" }}>
      {spec.values.slice(0, 3).map((_, i) => <Sfx key={`s${i}`} name="count" at={8 + i * 14} volume={0.3} />)}
      {spec.highlight != null && spec.highlight >= 0 && spec.highlight < 3 ? <Sfx name="thud" at={50 + spec.highlight * 14} volume={0.25} /> : null}
      {spec.values.slice(0, 3).map((v, i) => {
        const p = interpolate(frame, [8 + i * 14, 50 + i * 14], [0, 1], { ...clamp, easing: ease });
        return (
          <div key={i} style={{ textAlign: "center", opacity: Math.min(1, p * 2), maxWidth: 520 }}>
            <div style={numberStyle(t, 150, spec.highlight === i)}>{fmt(v * p, spec, v)}</div>
            <div style={{ fontFamily: t.body, fontSize: 38, color: t.text, marginTop: 10 }}>{spec.labels[i]}</div>
          </div>
        );
      })}
    </div>
  );
};

const Timeline: React.FC<{ spec: ChartSpec; frames: number }> = ({ spec, frames }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const n = spec.labels.length;
  const step = Math.max(6, Math.min(24, (frames * 0.6) / Math.max(n, 1)));
  if (t.id === "evidence") {
    const gap = Math.max(10, 40 - n * 3);
    return (
      <div style={{ position: "relative", display: "flex", flexDirection: "column", gap, paddingLeft: 8 }}>
        <div style={{ position: "absolute", left: 18, top: 20, bottom: 20, width: 1, background: "rgba(255,255,255,0.2)" }} />
        {spec.labels.map((_, i) => <Sfx key={`s${i}`} name={spec.highlight === i ? "thud" : "blip"} at={8 + i * step} volume={spec.highlight === i ? 0.25 : 0.25} />)}
        {spec.labels.map((label, i) => {
          const p = interpolate(frame, [8 + i * step, 22 + i * step], [0, 1], clamp);
          const [date, ...rest] = label.split("|");
          const hi = spec.highlight === i;
          const c = hi ? t.accent : t.accent2;
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 40, opacity: p, transform: `translateX(${(1 - p) * -24}px)` }}>
              <div style={{ width: 20, height: 20, borderRadius: 10, border: `2px solid ${c}`, background: hi ? c : t.base, flexShrink: 0,
                boxShadow: `0 0 14px ${c}88`, position: "relative", zIndex: 1 }} />
              <div style={{ width: 230, ...monoLabel(t, 26, c), letterSpacing: 2 }}>{date.trim()}</div>
              <div style={{ fontFamily: t.body, fontSize: 36, color: hi ? t.text : "rgba(232,229,222,0.8)", fontWeight: hi ? 600 : 400 }}>{rest.join("|").trim()}</div>
            </div>
          );
        })}
      </div>
    );
  }
  return (
    <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: Math.max(10, 40 - n * 3) }}>
      {spec.labels.map((label, i) => {
        const p = interpolate(frame, [8 + i * step, 22 + i * step], [0, 1], clamp);
        const [date, ...rest] = label.split("|");
        const hi = spec.highlight === i;
        return (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 36, opacity: p, transform: `translateX(${(1 - p) * -30}px)` }}>
            <div style={{ width: 22, height: 22, borderRadius: t.id === "casefile" ? 0 : 11, background: hi ? t.accent : t.id === "signal" ? t.muted : t.ink, flexShrink: 0 }} />
            <div style={{ fontFamily: t.id === "casefile" ? t.display : t.body, width: 300, fontSize: 32, color: hi ? t.accent : t.text, fontWeight: 700,
              textTransform: t.id === "casefile" || t.id === "signal" ? "uppercase" : "none" }}>{date.trim()}</div>
            <div style={{ fontFamily: t.body, fontSize: 34, color: t.text,
              background: hi && t.id === "casefile" ? `linear-gradient(transparent 50%, ${t.accent2} 50%)` : undefined }}>{rest.join("|").trim()}</div>
          </div>
        );
      })}
    </div>
  );
};

const Statement: React.FC<{ spec: ChartSpec }> = ({ spec }) => {
  const t = useTheme();
  const bar = useEnter(4);
  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center" }}>
      <Sfx name="thud" at={8} volume={0.2} />
      <div style={{ width: 220 * bar, height: 8, background: t.accent, marginBottom: 40 }} />
      <div style={{ ...headline(t, 92), maxWidth: 1500 }}>{spec.title}</div>
      {spec.subtitle ? <div style={{ fontFamily: t.body, fontSize: 40, color: t.muted, marginTop: 24 }}>{spec.subtitle}</div> : null}
    </div>
  );
};

export const ChartCard: React.FC<{ spec: ChartSpec; frames: number }> = ({ spec, frames }) => (
  <Panel frames={frames} tag={spec.kind === "timeline" ? "timeline" : spec.kind === "statement" ? "finding" : "recorded values"}
    file={`${slug(spec.title)}.${spec.kind === "timeline" ? "log" : "csv"}`}>
    {spec.kind === "big_number" || spec.kind === "statement" ? null : <ChartHeader spec={spec} />}
    {spec.kind === "statement" ? <Statement spec={spec} /> : null}
    {spec.kind === "bar" ? <BarChart spec={spec} /> : null}
    {spec.kind === "big_number" ? <BigNumber spec={spec} /> : null}
    {spec.kind === "comparison" ? <Comparison spec={spec} /> : null}
    {spec.kind === "timeline" ? <Timeline spec={spec} frames={frames} /> : null}
    <SourceTag text={spec.source} />
  </Panel>
);

// Placeholder for an on-screen demo you record yourself. Dashed so it's obvious in review.
export const DemoCard: React.FC<{ text: string; frames: number }> = ({ text, frames }) => {
  const t = useTheme();
  return (
    <Panel frames={frames} tag="demo" file="screen-recording.mp4">
      <div style={{ flex: 1, border: `4px dashed ${t.accent}`, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", padding: 80 }}>
        <div style={{ fontFamily: t.body, fontSize: 34, color: t.accent, letterSpacing: 6, fontWeight: 700 }}>DEMO GOES HERE</div>
        <div style={{ fontFamily: t.body, fontSize: 48, color: t.text, textAlign: "center", marginTop: 30, maxWidth: 1300 }}>{text}</div>
      </div>
    </Panel>
  );
};

// ---------- demo replay ----------

const humanTime = (m: number) =>
  m < 60 ? `${m} min` : m < 8 * 60 ? `${+(m / 60).toFixed(1)} h` : `${+(m / 480).toFixed(1)} day${m >= 960 ? "s" : ""}`;

// The pair to replay side by side: the first messy task and the clean task closest to it in length.
const pickPair = (tasks: DemoTask[]): DemoTask[] => {
  const messy = tasks.find((x) => x.version === "messy");
  const clean = tasks.filter((x) => x.version === "clean");
  if (!messy || !clean.length) return tasks.slice(0, 2);
  const c = clean.reduce((a, b) => (Math.abs(b.human_minutes - messy.human_minutes) < Math.abs(a.human_minutes - messy.human_minutes) ? b : a));
  return [c, messy];
};

const Verdict: React.FC<{ send: boolean | null; size?: number }> = ({ send, size = 20 }) => {
  const t = useTheme();
  const color = send === true ? t.accent2 : send === false ? t.accent : t.muted;
  return (
    <span style={{ ...monoLabel(t, size, color), letterSpacing: 2, border: `1.5px solid ${color}`, padding: "3px 10px", borderRadius: 3 }}>
      {send === true ? "Would send" : send === false ? "Wouldn't send" : "No verdict"}
    </span>
  );
};

// One task replayed: the prompt, the answer typing out, then the checklist ticking off.
const TaskRun: React.FC<{ task: DemoTask; model: string; frames: number; delay: number }> = ({ task, model, frames, delay }) => {
  const t = useTheme();
  const frame = useCurrentFrame() - delay;
  const typeEnd = frames * 0.55;
  const shown = Math.floor(interpolate(frame, [28, typeEnd], [0, task.output.length], clamp));
  const checksStart = typeEnd + 6;
  const messy = task.version === "messy";
  const passed = task.checks.filter((c) => c.passed).length;
  const tag = messy ? t.accent : t.accent2;
  return (
    <Window tag={`chat / ${messy ? "messy" : "clean"} brief`} file={model} style={{ flex: 1, minWidth: 0 }} bodyStyle={{ padding: "26px 34px", gap: 16 }}>
      <TypingSfx from={delay + 28} to={delay + typeEnd} volume={0.22} />
      {task.checks.slice(0, 4).map((c, i) => <Sfx key={`s${i}`} name={c.passed ? "check" : "miss"} at={delay + checksStart + i * 7} volume={0.2} />)}
      <Sfx name={task.send === false ? "thud" : "blip"} at={delay + checksStart + 30} volume={task.send === false ? 0.28 : 0.3} />
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <span style={{ ...monoLabel(t, 18, tag), border: `1.5px solid ${tag}`, padding: "2px 10px", borderRadius: 3 }}>{task.version}</span>
        <span style={{ ...monoLabel(t, 18) }}>~{humanTime(task.human_minutes)} for a person</span>
      </div>
      <div style={{ ...headline(t, 36), letterSpacing: 1 }}>{task.label}</div>
      {/* A plain chat: the task as the user's message on the right, the AI's reply streaming in below. */}
      <div style={{ position: "relative", flex: 1, minHeight: 0, overflow: "hidden", display: "flex", flexDirection: "column", justifyContent: "flex-end",
        gap: 14, maskImage: "linear-gradient(transparent, black 22%)", WebkitMaskImage: "linear-gradient(transparent, black 22%)" }}>
        <div style={{ alignSelf: "flex-end", maxWidth: "82%", background: "rgba(108,196,240,0.12)", border: "1px solid rgba(108,196,240,0.25)",
          borderRadius: "16px 16px 4px 16px", padding: "12px 16px", fontFamily: t.body, fontSize: 18, lineHeight: 1.4,
          color: "rgba(232,229,222,0.8)", maxHeight: 112, overflow: "hidden", flexShrink: 0,
          opacity: interpolate(frame, [0, 8], [0, 1], clamp), transform: `translateY(${interpolate(frame, [0, 8], [12, 0], clamp)}px)` }}>
          {task.prompt}
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "flex-start", opacity: interpolate(frame, [12, 18], [0, 1], clamp) }}>
          <div style={{ width: 30, height: 30, borderRadius: 15, flexShrink: 0, border: `1.5px solid ${t.accent2}`, display: "flex",
            alignItems: "center", justifyContent: "center", fontFamily: t.mono, fontSize: 12, fontWeight: 700, color: t.accent2 }}>AI</div>
          <div style={{ flex: 1, minWidth: 0, fontFamily: t.body, fontSize: 20, lineHeight: 1.45, color: t.text, whiteSpace: "pre-wrap" }}>
            {shown === 0 && frame > 12 ? <span style={{ color: t.muted }}>{"thinking" + ".".repeat(1 + (Math.floor(frame / 6) % 3))}</span> : task.output.slice(0, shown)}
            <span style={{ display: "inline-block", width: 10, height: 22, background: t.accent2, marginLeft: 3, verticalAlign: "middle",
              opacity: shown > 0 && shown < task.output.length && Math.floor(frame / 8) % 2 === 0 ? 1 : 0 }} />
          </div>
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {task.checks.slice(0, 4).map((c, i) => {
          const p = interpolate(frame, [checksStart + i * 7, checksStart + i * 7 + 8], [0, 1], clamp);
          return (
            <div key={i} style={{ display: "flex", gap: 12, alignItems: "center", opacity: p, fontFamily: t.body, fontSize: 19,
              color: c.passed ? "rgba(232,229,222,0.85)" : t.text }}>
              <span style={{ fontFamily: t.mono, fontWeight: 700, color: c.passed ? t.accent2 : t.accent, width: 20 }}>{c.passed ? "✓" : "✗"}</span>
              <span style={{ flex: 1, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.item}</span>
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 20, opacity: interpolate(frame, [checksStart + 30, checksStart + 40], [0, 1], clamp) }}>
        <span style={{ ...monoLabel(t, 18) }}>{Math.round(task.seconds)} s · ${task.cost.toFixed(2)} · checklist {passed}/{task.checks.length}</span>
        <div style={{ flex: 1 }} />
        <Verdict send={task.send} size={18} />
      </div>
    </Window>
  );
};

// The whole test at a glance: every task, its length, its checklist score and the human verdict.
const Scorecard: React.FC<{ demo: DemoResult }> = ({ demo }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const cols = "1fr 150px 130px 230px 220px";
  return (
    <Window tag="scorecard" file={`${slug(demo.title)}.csv`} style={{ flex: 1 }} bodyStyle={{ padding: "40px 60px" }}>
      {demo.tasks.map((x, i) => <Sfx key={`s${i}`} name={x.send === false ? "thud" : "blip"} at={6 + i * 6} volume={x.send === false ? 0.25 : 0.28} />)}
      <div style={{ ...headline(t, 64), letterSpacing: 1.5 }}>{demo.title}</div>
      <div style={{ ...monoLabel(t, 20), marginTop: 10, marginBottom: 30 }}>{demo.job} · tested on {demo.model}</div>
      <div style={{ display: "grid", gridTemplateColumns: cols, gap: "0 24px", ...monoLabel(t, 18), paddingBottom: 12,
        borderBottom: "1px solid rgba(255,255,255,0.15)" }}>
        <span>Task</span><span>Person</span><span>Brief</span><span>Checklist</span><span>Send as-is?</span>
      </div>
      {demo.tasks.map((x, i) => {
        const p = interpolate(frame, [6 + i * 6, 16 + i * 6], [0, 1], clamp);
        const passed = x.checks.filter((c) => c.passed).length;
        const share = x.checks.length ? passed / x.checks.length : 0;
        return (
          <div key={i} style={{ display: "grid", gridTemplateColumns: cols, gap: "0 24px", alignItems: "center", padding: "16px 0",
            borderBottom: "1px solid rgba(255,255,255,0.06)", opacity: p, transform: `translateX(${(1 - p) * -20}px)` }}>
            <span style={{ fontFamily: t.body, fontSize: 26, color: t.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{x.label}</span>
            <span style={{ ...monoLabel(t, 20, "rgba(232,229,222,0.7)"), letterSpacing: 1 }}>~{humanTime(x.human_minutes)}</span>
            <span style={{ ...monoLabel(t, 20, x.version === "messy" ? t.accent : t.accent2), letterSpacing: 1 }}>{x.version}</span>
            <span style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span style={{ width: 110, height: 10, background: "rgba(255,255,255,0.08)" }}>
                <span style={{ display: "block", height: "100%", width: `${share * 100 * p}%`, background: share >= 0.75 ? t.accent2 : t.accent }} />
              </span>
              <span style={{ ...monoLabel(t, 20, t.text), letterSpacing: 1 }}>{passed}/{x.checks.length}</span>
            </span>
            <span><Verdict send={x.send} /></span>
          </div>
        );
      })}
      <div style={{ position: "absolute", left: 60, bottom: 30, ...monoLabel(t, 17, "rgba(232,229,222,0.45)"), letterSpacing: 2 }}>
        Real output, replayed · one try per task, no help · {demo.tasks.some((x) => x.verdict_by === "AI reviewer") ? "verdicts by an AI reviewer · " : ""}not a benchmark
      </div>
    </Window>
  );
};

// A real test from `python -m pipeline demo`: a clean and a messy task side by side, then the scorecard.
export const DemoReplay: React.FC<{ demo: DemoResult; frames: number }> = ({ demo, frames }) => {
  const op = useInOut(frames);
  const enter = useEnter();
  const frame = useCurrentFrame();
  const pair = pickPair(demo.tasks);
  const split = Math.round(frames * 0.58);
  const runFrames = split - 10;
  const showCard = frame >= split;
  const cardIn = interpolate(frame, [split, split + 12], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ padding: "110px 120px 230px", opacity: op }}>
      <Sfx name="whoosh" volume={0.5} />
      <Sfx name="whoosh" at={split} volume={0.4} />
      {!showCard ? (
        <div style={{ flex: 1, minHeight: 0, display: "flex", gap: 36, transform: `translateY(${(1 - enter) * 30}px)`,
          opacity: interpolate(frame, [split - 10, split], [1, 0], clamp) }}>
          {pair.map((task, i) => <TaskRun key={i} task={task} model={demo.model} frames={runFrames} delay={i * 8} />)}
        </div>
      ) : (
        <div style={{ flex: 1, display: "flex", opacity: cardIn, transform: `scale(${0.98 + 0.02 * cardIn})` }}>
          <Sequence from={split} layout="none"><Scorecard demo={demo} /></Sequence>
        </div>
      )}
    </AbsoluteFill>
  );
};

// ---------- stock footage ----------

// Full-bleed and darkened (midnight, signal), black and white (newsprint),
// or a taped-down photo on the desk (casefile).
export const Footage: React.FC<{ src: string; frames: number }> = ({ src, frames }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const op = useInOut(frames, 10);
  const zoom = interpolate(frame, [0, frames], [1.0, 1.08]);
  const enter = useEnter();
  const video = <OffthreadVideo src={staticFile(src)} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />;
  if (t.footage === "window") {
    return (
      <AbsoluteFill style={{ opacity: op, alignItems: "center", paddingTop: 100 }}>
        <Sfx name="whoosh" volume={0.15} />
        <div style={{ transform: `translateY(${(1 - enter) * 30}px) scale(${0.98 + 0.02 * enter})` }}>
          <Window tag="footage" file={src.split("/").pop()} style={{ width: 1320, height: 800 }} bodyStyle={{ padding: 0 }}>
            <div style={{ width: "100%", height: "100%", overflow: "hidden", filter: "saturate(0.6) contrast(1.05) brightness(0.9)" }}>
              <div style={{ width: "100%", height: "100%", transform: `scale(${zoom})` }}>{video}</div>
            </div>
          </Window>
        </div>
      </AbsoluteFill>
    );
  }
  if (t.footage === "photo") {
    return (
      <AbsoluteFill style={{ opacity: op, alignItems: "center", paddingTop: 70 }}>
        <div style={{ width: 1180, height: 680, background: "#FFF", padding: 22, boxShadow: "0 24px 60px rgba(60,40,10,0.35)",
          transform: `rotate(${-2 + enter * 0.8}deg) translateY(${(1 - enter) * 40}px)`, position: "relative" }}>
          <div style={{ width: "100%", height: "100%", overflow: "hidden", filter: "sepia(0.25) contrast(1.05)" }}>
            <div style={{ width: "100%", height: "100%", transform: `scale(${zoom})` }}>{video}</div>
          </div>
          <div style={{ position: "absolute", top: -22, left: 470, width: 220, height: 52, background: "rgba(245,230,180,0.75)", transform: "rotate(-3deg)" }} />
        </div>
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ opacity: op }}>
      <AbsoluteFill style={{ transform: `scale(${zoom})`, filter: t.footage === "mono" ? "grayscale(1) contrast(1.25)" : undefined }}>{video}</AbsoluteFill>
      <AbsoluteFill style={{ background: t.footage === "mono"
        ? "linear-gradient(180deg, rgba(14,14,14,0.35), rgba(14,14,14,0.72))"
        : "linear-gradient(180deg, rgba(10,10,10,0.5), rgba(10,10,10,0.78))" }} />
    </AbsoluteFill>
  );
};

// ---------- keyword callouts, posts, soundbites (Dec 7 2026, after the niche's top channels) ----------

// Two to four words, huge, in the middle of an empty screen. Replaces full subtitles: the viewer
// hears the sentence and sees only the words that matter.
export const KeyCallout: React.FC<{ text: string; frames: number }> = ({ text, frames }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const op = useInOut(frames, 6);
  const words = text.split(/\s+/);
  const last = words.length - 1;
  const sweep = interpolate(frame, [6, 18], [0, 1], { ...clamp, easing: ease });
  const size = text.length > 26 ? 120 : text.length > 16 ? 150 : 190;
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", opacity: op, padding: "0 160px" }}>
      <Sfx name="blip" volume={0.35} />
      <div style={{ textAlign: "center", fontFamily: t.display, fontWeight: 700, fontSize: size, lineHeight: 0.95, textTransform: "uppercase",
        letterSpacing: 2, color: t.text, textShadow: "0 8px 40px rgba(0,0,0,0.8)", textWrap: "balance" } as React.CSSProperties}>
        {words.map((w, i) => {
          const enter = interpolate(frame, [i * 3, i * 3 + 10], [0, 1], { ...clamp, easing: ease });
          return (
            <span key={i} style={{ display: "inline-block", marginRight: i < last ? "0.25em" : 0, opacity: enter,
              transform: `translateY(${(1 - enter) * 30}px)`, color: i === last ? t.accent2 : t.text,
              textShadow: i === last ? `0 0 40px ${t.accent2}55` : undefined }}>{w}</span>
          );
        })}
      </div>
      <div style={{ height: 6, width: 260 * sweep, marginTop: 30, background: t.accent2, boxShadow: `0 0 20px ${t.accent2}` }} />
    </AbsoluteFill>
  );
};

// A real post (X, LinkedIn, a blog...) rebuilt as a plain card: name, handle, date, the exact words, the
// key phrase swept in red. No platform logos or look-alike UI: the source line says where it was posted.
export const PostCard: React.FC<{ author: string; handle?: string; date?: string; text: string; highlight?: string; source?: string; frames: number }> = ({
  author, handle, date, text, highlight, source, frames,
}) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const op = useInOut(frames);
  const enter = useEnter(2);
  const markAt = Math.min(frames * 0.4, 24);
  const mark = interpolate(frame, [markAt, markAt + 14], [0, 1], { ...clamp, easing: ease });
  const i = highlight ? text.toLowerCase().indexOf(highlight.toLowerCase()) : -1;
  const before = i >= 0 ? text.slice(0, i) : text;
  const hit = i >= 0 ? text.slice(i, i + highlight!.length) : "";
  const after = i >= 0 ? text.slice(i + highlight!.length) : "";
  const size = text.length > 220 ? 48 : text.length > 130 ? 58 : 70;
  const initials = author.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", opacity: op, paddingBottom: 60 }}>
      <Sfx name="whoosh" volume={0.4} />
      {hit ? <Sfx name="highlight" at={markAt} volume={0.3} /> : null}
      <div style={{ position: "relative", width: 1240, background: "rgba(16,18,21,0.97)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 18,
        padding: "52px 70px 96px", boxShadow: "0 40px 90px rgba(0,0,0,0.6)", transform: `translateY(${(1 - enter) * 40}px)` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <div style={{ width: 84, height: 84, borderRadius: 42, background: "rgba(108,196,240,0.18)", border: `2px solid ${t.accent2}`,
            display: "flex", alignItems: "center", justifyContent: "center", fontFamily: t.display, fontWeight: 700, fontSize: 36, color: t.accent2 }}>{initials}</div>
          <div>
            <div style={{ fontFamily: t.body, fontWeight: 700, fontSize: 38, color: t.text }}>{author}</div>
            {handle ? <div style={{ fontFamily: t.body, fontSize: 28, color: t.muted }}>{handle}</div> : null}
          </div>
        </div>
        <div style={{ fontFamily: t.body, fontWeight: 500, fontSize: size, lineHeight: 1.32, color: t.text, marginTop: 34 }}>
          {before}
          {hit ? (
            <span style={{ backgroundImage: `linear-gradient(transparent 88%, ${t.accent} 88%)`, backgroundRepeat: "no-repeat",
              backgroundSize: `${mark * 100}% 100%`, boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone",
              color: mark > 0.5 ? "#FFFFFF" : t.text } as React.CSSProperties}>{hit}</span>
          ) : null}
          {after}
        </div>
        <SourceTag text={source ?? date} />
      </div>
    </AbsoluteFill>
  );
};

// A short real-voice clip (a few seconds of an interview or keynote), full screen with its sound,
// and a lower third: who, what, where it's from. Without a clip file it shows the words as a quote card.
export const Soundbite: React.FC<{ src?: string; speaker: string; role?: string; text: string; source?: string; frames: number }> = ({
  src, speaker, role, text, source, frames,
}) => {
  const t = useTheme();
  const op = useInOut(frames, 6);
  const enter = useEnter(6);
  if (!src) return <QuoteCard speaker={speaker} role={role} text={text} source={source} frames={frames} />;
  return (
    <AbsoluteFill style={{ opacity: op, backgroundColor: "#000" }}>
      <OffthreadVideo src={staticFile(src)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      <AbsoluteFill style={{ background: "linear-gradient(180deg, transparent 60%, rgba(0,0,0,0.65))" }} />
      <div style={{ position: "absolute", left: 90, bottom: 110, opacity: enter, transform: `translateX(${(1 - enter) * -30}px)`,
        borderLeft: `6px solid ${t.accent2}`, paddingLeft: 24 }}>
        <div style={{ fontFamily: t.display, fontWeight: 700, fontSize: 52, letterSpacing: 2, textTransform: "uppercase", color: t.text }}>{speaker}</div>
        <div style={{ ...monoLabel(t, 20, "rgba(232,229,222,0.8)"), marginTop: 6 }}>{[role, source].filter(Boolean).join(" · ")}</div>
      </div>
    </AbsoluteFill>
  );
};
