import React from "react";
import { AbsoluteFill, Easing, interpolate, OffthreadVideo, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { fontFamily, theme } from "./theme";
import type { Caption, ChartSpec } from "./types";

const ease = Easing.bezier(0.16, 1, 0.3, 1);

export const useEnter = (delay = 0) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping: 200 }, durationInFrames: Math.round(fps * 0.6) });
};

// Fade in at the start and out at the end of a Sequence of `frames` length.
export const useInOut = (frames: number, fade = 12) => {
  const frame = useCurrentFrame();
  return interpolate(frame, [0, fade, Math.max(fade + 1, frames - fade), frames], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
};

export const Background: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / 30;
  const x1 = 30 + 10 * Math.sin(t / 9);
  const y1 = 30 + 8 * Math.cos(t / 11);
  const x2 = 70 + 10 * Math.cos(t / 13);
  const y2 = 70 + 8 * Math.sin(t / 7);
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at ${x1}% ${y1}%, rgba(79,209,197,0.16), transparent 45%),
                     radial-gradient(circle at ${x2}% ${y2}%, rgba(99,132,255,0.14), transparent 50%),
                     linear-gradient(160deg, ${theme.bg}, ${theme.bg2})`,
      }}
    >
      <AbsoluteFill
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)",
          backgroundSize: "80px 80px",
          backgroundPosition: `${(-frame * 0.3) % 80}px 0px`,
        }}
      />
    </AbsoluteFill>
  );
};

// The sentence Dean is reading, big in the centre (when nothing else is on screen)
// or small at the bottom (under a chart or quote). Words light up as they are spoken.
export const CaptionText: React.FC<{ caption: Caption; time: number; compact: boolean }> = ({ caption, time, compact }) => {
  const words = caption.words?.length ? caption.words : [{ start: caption.start, text: caption.text }];
  const enter = useEnter();
  return (
    <AbsoluteFill
      style={{
        justifyContent: compact ? "flex-end" : "center",
        alignItems: "center",
        padding: compact ? "0 220px 70px" : "0 200px",
      }}
    >
      <div
        style={{
          fontFamily,
          fontWeight: compact ? 600 : 800,
          fontSize: compact ? 38 : 76,
          lineHeight: 1.18,
          textAlign: "center",
          color: theme.text,
          letterSpacing: compact ? 0 : -1,
          opacity: enter,
          transform: `translateY(${(1 - enter) * 20}px)`,
          textShadow: "0 4px 24px rgba(0,0,0,0.45)",
          background: compact ? "rgba(11,18,32,0.72)" : "transparent",
          borderRadius: 14,
          padding: compact ? "14px 26px" : 0,
        }}
      >
        {words.map((w, i) => (
          <span key={i} style={{ color: time >= w.start ? theme.text : "rgba(243,245,249,0.32)" }}>
            {w.text}
            {i < words.length - 1 ? " " : ""}
          </span>
        ))}
      </div>
    </AbsoluteFill>
  );
};

export const ChapterCard: React.FC<{ number: number; title: string; frames: number }> = ({ number, title, frames }) => {
  const op = useInOut(frames);
  const enter = useEnter();
  const bar = useEnter(6);
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", opacity: op, background: "rgba(11,18,32,0.85)" }}>
      <div style={{ fontFamily, color: theme.accent, fontSize: 34, fontWeight: 600, letterSpacing: 8, textTransform: "uppercase", opacity: enter }}>
        Chapter {number}
      </div>
      <div style={{ width: 160 * bar, height: 4, background: theme.accent, margin: "26px 0" }} />
      <div
        style={{
          fontFamily, color: theme.text, fontSize: 84, fontWeight: 800, textAlign: "center", maxWidth: 1500,
          letterSpacing: -1.5, transform: `translateY(${(1 - enter) * 30}px)`, opacity: enter,
        }}
      >
        {title}
      </div>
    </AbsoluteFill>
  );
};

export const SourceTag: React.FC<{ text?: string }> = ({ text }) =>
  text ? (
    <div style={{ position: "absolute", left: 0, bottom: 10, fontFamily, fontSize: 24, color: theme.muted }}>
      Source: {text}
    </div>
  ) : null;

const Panel: React.FC<{ children: React.ReactNode; frames: number }> = ({ children, frames }) => {
  const op = useInOut(frames);
  const enter = useEnter();
  return (
    <AbsoluteFill style={{ padding: "110px 140px 230px", opacity: op }}>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", transform: `scale(${0.97 + 0.03 * enter})` }}>{children}</div>
    </AbsoluteFill>
  );
};

export const QuoteCard: React.FC<{ speaker: string; role?: string; text: string; source?: string; frames: number }> = ({
  speaker, role, text, source, frames,
}) => {
  const frame = useCurrentFrame();
  const shown = Math.floor(interpolate(frame, [8, Math.min(frames * 0.6, 8 + text.length * 1.1)], [0, text.length], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp",
  }));
  const enter = useEnter(4);
  return (
    <Panel frames={frames}>
      <div style={{ display: "flex", flex: 1, alignItems: "center", gap: 60 }}>
        <div style={{ width: 8, alignSelf: "stretch", background: theme.accent, borderRadius: 4, transform: `scaleY(${enter})` }} />
        <div>
          <div style={{ fontFamily, fontSize: 64, fontWeight: 600, color: theme.text, lineHeight: 1.3, maxWidth: 1450 }}>
            <span>“{text.slice(0, shown)}</span>
            <span style={{ opacity: 0 }}>{text.slice(shown)}</span>
            <span style={{ opacity: shown >= text.length ? 1 : 0 }}>”</span>
          </div>
          <div style={{ fontFamily, marginTop: 46, fontSize: 36, color: theme.accent, fontWeight: 600, opacity: enter }}>{speaker}</div>
          {role ? <div style={{ fontFamily, fontSize: 30, color: theme.muted, marginTop: 8, opacity: enter }}>{role}</div> : null}
        </div>
      </div>
      <SourceTag text={source} />
    </Panel>
  );
};

// `target` is the final value, so a number that ends whole never shows decimals mid-animation.
const fmt = (v: number, spec: ChartSpec, target: number = v) => {
  const digits = Math.abs(target) >= 100 || Number.isInteger(target) ? 0 : 1;
  return `${spec.value_prefix ?? ""}${v.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits })}${spec.value_suffix ?? ""}`;
};

const ChartHeader: React.FC<{ spec: ChartSpec }> = ({ spec }) => (
  <div style={{ marginBottom: 50 }}>
    <div style={{ fontFamily, fontSize: 58, fontWeight: 800, color: theme.text, letterSpacing: -1 }}>{spec.title}</div>
    {spec.subtitle ? <div style={{ fontFamily, fontSize: 32, color: theme.muted, marginTop: 10 }}>{spec.subtitle}</div> : null}
  </div>
);

const BarChart: React.FC<{ spec: ChartSpec }> = ({ spec }) => {
  const frame = useCurrentFrame();
  const max = Math.max(...spec.values.map(Math.abs), 1);
  const n = spec.values.length;
  const rowH = Math.min(110, 560 / Math.max(n, 1));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: rowH * 0.28 }}>
      {spec.values.map((v, i) => {
        const p = interpolate(frame, [10 + i * 6, 40 + i * 6], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
        const hi = spec.highlight === i;
        return (
          <div key={i} style={{ display: "flex", alignItems: "center", height: rowH * 0.72 }}>
            <div style={{ fontFamily, width: 520, fontSize: 32, color: hi ? theme.text : theme.muted, fontWeight: hi ? 700 : 400, paddingRight: 30, textAlign: "right" }}>
              {spec.labels[i]}
            </div>
            <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 24 }}>
              <div style={{ height: rowH * 0.6, width: `${(Math.abs(v) / max) * 78 * p}%`, minWidth: 4, background: hi ? theme.accent2 : theme.accent, borderRadius: 8 }} />
              <div style={{ fontFamily, fontSize: 36, fontWeight: 800, color: theme.text, opacity: p }}>{fmt(v * p, spec, v)}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

const BigNumber: React.FC<{ spec: ChartSpec }> = ({ spec }) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [6, 50], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
  const v = spec.values[0] ?? 0;
  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center" }}>
      <div style={{ fontFamily, fontSize: 230, fontWeight: 800, color: theme.accent, letterSpacing: -6 }}>{fmt(v * p, spec, v)}</div>
      <div style={{ fontFamily, fontSize: 52, color: theme.text, fontWeight: 600, textAlign: "center", maxWidth: 1400 }}>{spec.labels[0] ?? spec.title}</div>
    </div>
  );
};

const Comparison: React.FC<{ spec: ChartSpec }> = ({ spec }) => {
  const frame = useCurrentFrame();
  return (
    <div style={{ flex: 1, display: "flex", justifyContent: "space-around", alignItems: "center" }}>
      {spec.values.slice(0, 3).map((v, i) => {
        const p = interpolate(frame, [8 + i * 14, 50 + i * 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
        const hi = spec.highlight === i;
        return (
          <div key={i} style={{ textAlign: "center", opacity: Math.min(1, p * 2), maxWidth: 520 }}>
            <div style={{ fontFamily, fontSize: 150, fontWeight: 800, color: hi ? theme.accent2 : theme.accent, letterSpacing: -4 }}>{fmt(v * p, spec, v)}</div>
            <div style={{ fontFamily, fontSize: 38, color: theme.text, marginTop: 10 }}>{spec.labels[i]}</div>
          </div>
        );
      })}
    </div>
  );
};

const Timeline: React.FC<{ spec: ChartSpec; frames: number }> = ({ spec, frames }) => {
  const frame = useCurrentFrame();
  const n = spec.labels.length;
  const step = Math.max(6, Math.min(24, (frames * 0.6) / Math.max(n, 1)));
  return (
    <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: Math.max(10, 40 - n * 3) }}>
      {spec.labels.map((label, i) => {
        const p = interpolate(frame, [8 + i * step, 22 + i * step], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        const [date, ...rest] = label.split("|");
        const hi = spec.highlight === i;
        return (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 36, opacity: p, transform: `translateX(${(1 - p) * -30}px)` }}>
            <div style={{ width: 22, height: 22, borderRadius: 11, background: hi ? theme.accent2 : theme.accent, flexShrink: 0 }} />
            <div style={{ fontFamily, width: 300, fontSize: 32, color: hi ? theme.accent2 : theme.accent, fontWeight: 700 }}>{date.trim()}</div>
            <div style={{ fontFamily, fontSize: 34, color: theme.text }}>{rest.join("|").trim()}</div>
          </div>
        );
      })}
    </div>
  );
};

const Statement: React.FC<{ spec: ChartSpec }> = ({ spec }) => {
  const bar = useEnter(4);
  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center" }}>
      <div style={{ width: 220 * bar, height: 6, background: theme.accent, marginBottom: 40 }} />
      <div style={{ fontFamily, fontSize: 88, fontWeight: 800, color: theme.text, letterSpacing: -2, maxWidth: 1500, lineHeight: 1.1 }}>{spec.title}</div>
      {spec.subtitle ? <div style={{ fontFamily, fontSize: 40, color: theme.muted, marginTop: 24 }}>{spec.subtitle}</div> : null}
    </div>
  );
};

export const ChartCard: React.FC<{ spec: ChartSpec; frames: number }> = ({ spec, frames }) => (
  <Panel frames={frames}>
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
export const DemoCard: React.FC<{ text: string; frames: number }> = ({ text, frames }) => (
  <Panel frames={frames}>
    <div style={{ flex: 1, border: `4px dashed ${theme.accent2}`, borderRadius: 24, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", padding: 80 }}>
      <div style={{ fontFamily, fontSize: 34, color: theme.accent2, letterSpacing: 6, fontWeight: 700 }}>DEMO GOES HERE</div>
      <div style={{ fontFamily, fontSize: 48, color: theme.text, textAlign: "center", marginTop: 30, maxWidth: 1300 }}>{text}</div>
    </div>
  </Panel>
);

// Stock footage behind the narration: muted, slowly zooming, darkened so captions stay readable.
export const Footage: React.FC<{ src: string; frames: number }> = ({ src, frames }) => {
  const frame = useCurrentFrame();
  const op = useInOut(frames, 10);
  const zoom = interpolate(frame, [0, frames], [1.0, 1.08]);
  return (
    <AbsoluteFill style={{ opacity: op }}>
      <AbsoluteFill style={{ transform: `scale(${zoom})` }}>
        <OffthreadVideo src={staticFile(src)} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(11,18,32,0.55), rgba(11,18,32,0.78))" }} />
    </AbsoluteFill>
  );
};
