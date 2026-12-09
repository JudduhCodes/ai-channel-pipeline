// Explainer scenes (Dec 7, after JD's Worth Knowing reference): a picture of the idea in each beat,
// full screen on the evidence desk. Count grids, rows of people, flows between icons, and stamps.
// Same rules as the rest of the look: cyan is data, red is the one thing that matters, calm motion.
import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";
import { Theme, useTheme } from "./theme";
import { ICONS } from "./icons";
import { Sfx, SourceTag, monoLabel, useInOut } from "./components";
import type { SceneItem, SceneSpec } from "./types";
import { StoryScene } from "./story";

const ease = Easing.bezier(0.16, 1, 0.3, 1);
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const Icon: React.FC<{ name: string; size: number; color: string; width?: number; style?: React.CSSProperties }> = ({
  name, size, color, width = 1.6, style,
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round"
    strokeLinejoin="round" style={style} dangerouslySetInnerHTML={{ __html: ICONS[name] ?? ICONS["question"] }} />
);

// Idle motion while a scene holds (JD, Dec 8: graphics stay up longer, so they must keep moving, calmly).
const pulse = (frame: number, period = 60, lo = 0.6, hi = 1) => lo + (hi - lo) * (0.5 + 0.5 * Math.sin((frame / period) * Math.PI * 2));

const title = (t: Theme, size: number, color?: string): React.CSSProperties => ({
  fontFamily: t.display, fontWeight: 700, fontSize: size, lineHeight: 1, textTransform: "uppercase", letterSpacing: 2, color: color ?? t.text,
});

// ---------- count grid: "13 in 100" as 100 tiles, 13 of them lit ----------

const GridScene: React.FC<{ spec: SceneSpec }> = ({ spec }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const total = Math.max(1, Math.min(400, Math.round(spec.total ?? 100)));
  const lit = Math.max(0, Math.min(total, Math.round(spec.lit ?? 0)));
  const cols = total <= 20 ? total : total <= 100 ? 10 : 20;
  const rows = Math.ceil(total / cols);
  const cell = Math.min(820 / cols, 760 / rows);
  const tile = cell * 0.78;
  const appear = 22; // frames for all tiles to arrive
  const light = appear + 8;
  const head = interpolate(frame, [0, 14], [0, 1], { ...clamp, easing: ease });
  const shown = interpolate(frame, [light, light + 16], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ flexDirection: "row", alignItems: "center", padding: "0 150px", gap: 110 }}>
      <Sfx name="count" volume={0.25} frames={appear} />
      {lit ? <Sfx name="thud" at={light} volume={0.3} /> : null}
      <div style={{ width: 640, opacity: head, transform: `translateY(${(1 - head) * 24}px)` }}>
        <div style={title(t, 150)}>{spec.title}</div>
        {spec.caption ? <div style={{ ...monoLabel(t, 26, "rgba(232,229,222,0.75)"), marginTop: 26, lineHeight: 1.5 }}>{spec.caption}</div> : null}
        {lit ? (
          <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 40, opacity: shown }}>
            <div style={{ width: 26, height: 26, borderRadius: 4, background: t.accent, boxShadow: `0 0 18px ${t.accent}88` }} />
            <div style={monoLabel(t, 22, t.text)}>{spec.items?.[0]?.label ?? `${lit} of ${total}`}</div>
          </div>
        ) : null}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, ${cell}px)`, gridAutoRows: `${cell}px` }}>
        {Array.from({ length: total }, (_, i) => {
          const p = interpolate(frame, [(i / total) * appear, (i / total) * appear + 6], [0, 1], clamp);
          const on = i < lit;
          const glow = on ? interpolate(frame, [light + (i / Math.max(lit, 1)) * 10, light + (i / Math.max(lit, 1)) * 10 + 8], [0, 1], clamp)
            * (frame > light + 30 ? pulse(frame - i * 3, 70, 0.7, 1) : 1) : 0;
          return (
            <div key={i} style={{ width: tile, height: tile, borderRadius: Math.max(2, tile * 0.14), opacity: p,
              border: `1.5px solid ${on && glow > 0.5 ? t.accent : "rgba(108,196,240,0.45)"}`,
              background: on ? `rgba(229,72,77,${0.9 * glow})` : "rgba(108,196,240,0.07)",
              boxShadow: on && glow ? `0 0 ${14 * glow}px ${t.accent}99` : undefined }} />
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// ---------- people: "6 in 10" as a row of people, some lit ----------

const PeopleScene: React.FC<{ spec: SceneSpec }> = ({ spec }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const total = Math.max(1, Math.min(20, Math.round(spec.total ?? 10)));
  const lit = Math.max(0, Math.min(total, Math.round(spec.lit ?? 0)));
  const perRow = total > 10 ? Math.ceil(total / 2) : total;
  const size = Math.min(150, 1500 / perRow);
  const light = 8 + total * 2 + 6;
  const head = interpolate(frame, [0, 14], [0, 1], { ...clamp, easing: ease });
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", gap: 60 }}>
      <Sfx name="count" volume={0.22} frames={total * 2 + 8} />
      {lit ? <Sfx name="thud" at={light} volume={0.3} /> : null}
      <div style={{ textAlign: "center", opacity: head }}>
        <div style={title(t, 120)}>{spec.title}</div>
        {spec.caption ? <div style={{ ...monoLabel(t, 26, "rgba(232,229,222,0.75)"), marginTop: 22 }}>{spec.caption}</div> : null}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", width: perRow * (size + 24), rowGap: 30 }}>
        {Array.from({ length: total }, (_, i) => {
          const p = interpolate(frame, [8 + i * 2, 16 + i * 2], [0, 1], { ...clamp, easing: ease });
          const on = i < lit;
          const g = on ? interpolate(frame, [light + i * 2, light + i * 2 + 8], [0, 1], clamp) * (frame > light + 30 ? pulse(frame - i * 4, 70, 0.75, 1) : 1) : 0;
          const color = g > 0.5 ? t.accent : "rgba(108,196,240,0.6)";
          return (
            <div key={i} style={{ width: size + 24, display: "flex", justifyContent: "center", opacity: p, transform: `translateY(${(1 - p) * 20}px)` }}>
              <Icon name="person" size={size} color={color} width={1.4}
                style={{ filter: g > 0.5 ? `drop-shadow(0 0 12px ${t.accent}aa)` : undefined }} />
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// ---------- a row of icons, joined by arrows ("flow"), "vs", or nothing ----------

const Node: React.FC<{ item: SceneItem; hi: boolean; mark?: string | null; p: number; size: number }> = ({ item, hi, mark, p, size }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const breathe = hi ? pulse(frame, 50, 0.55, 1) : 1;
  const ring = hi ? t.accent : t.accent2;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: size * 1.7, opacity: p,
      transform: `translateY(${(1 - p) * 26}px)` }}>
      <div style={{ position: "relative", width: size, height: size, borderRadius: size / 2, border: `2px solid ${ring}`,
        background: hi ? "rgba(229,72,77,0.10)" : "rgba(108,196,240,0.06)", display: "flex", alignItems: "center", justifyContent: "center",
        boxShadow: `0 0 ${hi ? 24 + 36 * breathe : 22}px ${ring}${hi ? "77" : "33"}` }}>
        <Icon name={item.icon} size={size * 0.5} color={hi ? t.text : t.accent2} />
        {hi && mark ? (
          <div style={{ position: "absolute", right: -6, top: -6, width: size * 0.34, height: size * 0.34, borderRadius: size, background: t.accent,
            display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `0 0 20px ${t.accent}` }}>
            <Icon name={mark} size={size * 0.2} color="#fff" width={2.4} />
          </div>
        ) : null}
      </div>
      <div style={{ ...title(t, size * 0.3, hi ? t.text : "rgba(232,229,222,0.9)"), marginTop: 30, textAlign: "center" }}>{item.label}</div>
      {item.note ? <div style={{ ...monoLabel(t, 20, hi ? t.accent : t.muted), marginTop: 14, textAlign: "center", lineHeight: 1.4 }}>{item.note}</div> : null}
    </div>
  );
};

const RowScene: React.FC<{ spec: SceneSpec; frames: number }> = ({ spec }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const items = (spec.items ?? []).slice(0, 4);
  const n = Math.max(items.length, 1);
  const size = n <= 2 ? 230 : n === 3 ? 200 : 170;
  const step = 16;
  const sep = spec.sep ?? (spec.type === "flow" ? "arrow" : "none");
  const hiAt = 10 + (n - 1) * step + 14;
  const head = interpolate(frame, [0, 14], [0, 1], { ...clamp, easing: ease });
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", paddingBottom: 40 }}>
      {items.map((_, i) => <Sfx key={i} name="blip" at={10 + i * step} volume={0.3} />)}
      {spec.highlight !== null && spec.highlight !== undefined ? <Sfx name="thud" at={hiAt} volume={0.3} /> : null}
      {spec.title ? <div style={{ ...title(t, 76), position: "absolute", top: 150, opacity: head, textAlign: "center", width: "100%" }}>{spec.title}</div> : null}
      <div style={{ display: "flex", alignItems: "flex-start" }}>
        {items.map((item, i) => {
          const p = interpolate(frame, [10 + i * step, 24 + i * step], [0, 1], { ...clamp, easing: ease });
          const hi = spec.highlight === i && frame >= hiAt;
          const link = i < n - 1 ? interpolate(frame, [18 + i * step, 18 + (i + 1) * step], [0, 1], { ...clamp, easing: ease }) : 0;
          return (
            <React.Fragment key={i}>
              <Node item={item} hi={hi} mark={spec.mark} p={p} size={size} />
              {i < n - 1 ? (
                <div style={{ width: n <= 2 ? 260 : 150, height: size, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  {sep === "arrow" ? (
                    <svg width="100%" height="40" viewBox="0 0 100 40" preserveAspectRatio="none" style={{ overflow: "visible" }}>
                      <line x1="0" y1="20" x2={92 * link} y2="20" stroke={t.accent2} strokeWidth="2" strokeDasharray="6 6" vectorEffect="non-scaling-stroke"
                        strokeDashoffset={link > 0.95 ? -frame * 0.6 : 0} />
                      {link > 0.95 ? <path d="M88 12 L98 20 L88 28" fill="none" stroke={t.accent2} strokeWidth="2" vectorEffect="non-scaling-stroke" /> : null}
                    </svg>
                  ) : sep === "vs" ? (
                    <div style={{ ...monoLabel(t, 30, t.muted), opacity: link }}>vs</div>
                  ) : sep === "plus" ? (
                    <div style={{ ...title(t, 70, t.muted), opacity: link }}>+</div>
                  ) : null}
                </div>
              ) : null}
            </React.Fragment>
          );
        })}
      </div>
      {spec.caption ? <div style={{ ...monoLabel(t, 24, "rgba(232,229,222,0.7)"), position: "absolute", bottom: 150, width: "100%", textAlign: "center",
        opacity: interpolate(frame, [hiAt, hiAt + 12], [0, 1], clamp) }}>{spec.caption}</div> : null}
    </AbsoluteFill>
  );
};

// ---------- stamp: one verdict, stamped in red ----------

const StampScene: React.FC<{ spec: SceneSpec }> = ({ spec }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const land = 8;
  const s = interpolate(frame, [land - 6, land], [1.6, 1], { ...clamp, easing: Easing.in(Easing.quad) });
  const op = interpolate(frame, [land - 6, land - 2], [0, 1], clamp);
  const icon = spec.items?.[0]?.icon;
  const size = (spec.title ?? "").length > 14 ? 130 : 170;
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
      <Sfx name="thud" at={land} volume={0.4} />
      {icon ? (
        <div style={{ marginBottom: 50, opacity: interpolate(frame, [0, 10], [0, 1], clamp) }}>
          <Icon name={icon} size={150} color="rgba(108,196,240,0.75)" width={1.2} />
        </div>
      ) : null}
      <div style={{ transform: `scale(${s}) rotate(-5deg)`, opacity: op, border: `8px solid ${t.accent}`, borderRadius: 14, padding: "18px 60px 10px",
        boxShadow: `0 0 ${30 + 30 * pulse(frame, 70)}px ${t.accent}44, inset 0 0 30px ${t.accent}22` }}>
        <div style={{ ...title(t, size, t.accent), letterSpacing: 8, textShadow: `0 0 24px ${t.accent}66` }}>{spec.title}</div>
      </div>
      {spec.caption ? <div style={{ ...monoLabel(t, 26, "rgba(232,229,222,0.75)"), marginTop: 60, opacity: interpolate(frame, [land + 6, land + 18], [0, 1], clamp),
        textAlign: "center", maxWidth: 1300, lineHeight: 1.5 }}>{spec.caption}</div> : null}
    </AbsoluteFill>
  );
};

// ---------- shift: a value moves along a track ("2035" -> "2027", "829 bits" -> "896 bits") ----------

const ShiftScene: React.FC<{ spec: SceneSpec }> = ({ spec }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const [from, to] = [spec.items?.[0], spec.items?.[1]];
  // Which side each value sits on: numbers keep their order on the track, words go old-left, new-right.
  const nf = parseFloat((from?.label ?? "").replace(/[^0-9.]/g, ""));
  const nt = parseFloat((to?.label ?? "").replace(/[^0-9.]/g, ""));
  const leftward = !isNaN(nf) && !isNaN(nt) && nt < nf;
  const x0 = leftward ? 1460 : 460;
  const x1 = leftward ? 460 : 1460;
  const head = interpolate(frame, [0, 14], [0, 1], { ...clamp, easing: ease });
  const a = interpolate(frame, [10, 22], [0, 1], { ...clamp, easing: ease });
  const move = interpolate(frame, [26, 56], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const land = interpolate(frame, [54, 64], [0, 1], { ...clamp, easing: ease });
  const x = x0 + (x1 - x0) * move;
  const ticks = Array.from({ length: 41 }, (_, i) => 260 + i * 35);
  const marker = (cx: number, color: string, label?: SceneItem, op = 1, glow = 0) => (
    <div style={{ position: "absolute", left: cx - 220, width: 440, top: 380, display: "flex", flexDirection: "column", alignItems: "center", opacity: op }}>
      <div style={{ ...title(t, 140, color), textShadow: glow ? `0 0 ${30 * glow}px ${color}88` : undefined }}>{label?.label}</div>
      {label?.note ? <div style={{ ...monoLabel(t, 22, color === t.accent ? t.accent : t.muted), marginTop: 14 }}>{label.note}</div> : null}
    </div>
  );
  return (
    <AbsoluteFill>
      <Sfx name="blip" at={10} volume={0.3} />
      <Sfx name="whoosh" at={26} volume={0.25} />
      <Sfx name="thud" at={56} volume={0.35} />
      {spec.title ? <div style={{ ...title(t, 76), position: "absolute", top: 170, width: "100%", textAlign: "center", opacity: head }}>{spec.title}</div> : null}
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
        <line x1={260} x2={1660} y1={680} y2={680} stroke="rgba(108,196,240,0.35)" strokeWidth={2} />
        {ticks.map((tx, i) => (
          <line key={i} x1={tx} x2={tx} y1={680} y2={i % 5 === 0 ? 650 : 666} stroke="rgba(108,196,240,0.35)" strokeWidth={i % 5 === 0 ? 2 : 1}
            opacity={interpolate(frame, [i * 0.4, i * 0.4 + 6], [0, 1], clamp)} />
        ))}
        <line x1={x0} x2={x} y1={720} y2={720} stroke={t.accent} strokeWidth={3} strokeDasharray="10 8" opacity={move > 0 ? 1 : 0} />
        <circle cx={x0} cy={680} r={12} fill="none" stroke={t.accent2} strokeWidth={3} opacity={a} />
        {land > 0.99 ? <circle cx={x} cy={680} r={14 + ((frame - 64) % 45) * 0.9} fill="none" stroke={t.accent} strokeWidth={2}
          opacity={Math.max(0, 1 - ((frame - 64) % 45) / 45)} /> : null}
        <circle cx={x} cy={680} r={14} fill={move > 0.02 ? t.accent : t.accent2} opacity={a}
          style={{ filter: `drop-shadow(0 0 ${8 + 10 * land}px ${t.accent})` }} />
      </svg>
      {marker(x0, move > 0.98 ? "rgba(232,229,222,0.35)" : t.accent2, from, a)}
      {marker(x1, t.accent, to, land, land)}
      {spec.caption ? <div style={{ ...monoLabel(t, 24, "rgba(232,229,222,0.7)"), position: "absolute", bottom: 170, width: "100%", textAlign: "center",
        opacity: land }}>{spec.caption}</div> : null}
    </AbsoluteFill>
  );
};

// ---------- anatomy: one object, with labelled parts drawn out to it ----------

const AnatomyScene: React.FC<{ spec: SceneSpec }> = ({ spec }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const center = spec.items?.[0];
  const parts = (spec.items ?? []).slice(1, 5);
  const head = interpolate(frame, [0, 14], [0, 1], { ...clamp, easing: ease });
  const obj = interpolate(frame, [4, 20], [0, 1], { ...clamp, easing: ease });
  const cx = 960, cy = 560;
  // Callout spots around the object: left/right, then top/bottom pairs.
  const spots = [[-1, -0.55], [1, -0.55], [-1, 0.55], [1, 0.55]].slice(0, parts.length);
  const step = 14;
  return (
    <AbsoluteFill>
      {parts.map((_, i) => <Sfx key={i} name="blip" at={22 + i * step} volume={0.28} />)}
      {spec.highlight !== null && spec.highlight !== undefined ? <Sfx name="thud" at={22 + parts.length * step + 6} volume={0.3} /> : null}
      {spec.title ? <div style={{ ...title(t, 72), position: "absolute", top: 130, width: "100%", textAlign: "center", opacity: head }}>{spec.title}</div> : null}
      <div style={{ position: "absolute", left: cx - 170, top: cy - 170, width: 340, height: 340, display: "flex", alignItems: "center", justifyContent: "center",
        opacity: obj, transform: `scale(${0.85 + 0.15 * obj})` }}>
        <svg width={340} height={340} style={{ position: "absolute" }}>
          <circle cx={170} cy={170} r={160} fill="rgba(108,196,240,0.05)" stroke="rgba(108,196,240,0.35)" strokeWidth={2} strokeDasharray="4 8"
            transform={`rotate(${frame * 0.4} 170 170)`} />
        </svg>
        <Icon name={center?.icon ?? "question"} size={200} color={t.accent2} width={1.2} style={{ filter: `drop-shadow(0 0 24px ${t.accent2}55)` }} />
      </div>
      {center?.label ? <div style={{ ...monoLabel(t, 24, t.text), position: "absolute", top: cy + 190, width: "100%", textAlign: "center", opacity: obj }}>{center.label}</div> : null}
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
        {parts.map((_, i) => {
          const [sx, sy] = spots[i];
          const p = interpolate(frame, [22 + i * step, 34 + i * step], [0, 1], { ...clamp, easing: ease });
          const hi = spec.highlight === i && frame >= 22 + parts.length * step + 6;
          const ax = cx + sx * 150, ay = cy + sy * 150;
          const bx = cx + sx * 380, by = cy + sy * 260;
          return (
            <g key={i} opacity={p}>
              <circle cx={ax} cy={ay} r={7} fill={hi ? t.accent : t.accent2} />
              <polyline points={`${ax},${ay} ${ax + (bx - ax) * p},${ay + (by - ay) * Math.min(1, p * 1.4)} `} fill="none" stroke={hi ? t.accent : t.accent2} strokeWidth={2} />
              <line x1={bx} x2={bx + sx * 60 * p} y1={by} y2={by} stroke={hi ? t.accent : t.accent2} strokeWidth={2} />
            </g>
          );
        })}
      </svg>
      {parts.map((part, i) => {
        const [sx, sy] = spots[i];
        const p = interpolate(frame, [30 + i * step, 42 + i * step], [0, 1], { ...clamp, easing: ease });
        const hi = spec.highlight === i && frame >= 22 + parts.length * step + 6;
        const bx = cx + sx * 460, by = cy + sy * 260;
        return (
          <div key={i} style={{ position: "absolute", top: by - 40, width: 420, opacity: p, textAlign: sx < 0 ? "right" : "left",
            left: sx < 0 ? bx - 420 : bx }}>
            <div style={{ ...title(t, 50, hi ? t.accent : t.text), textShadow: hi ? `0 0 20px ${t.accent}66` : undefined }}>{part.label}</div>
            {part.note ? <div style={{ ...monoLabel(t, 20, hi ? t.accent : t.muted), marginTop: 10, lineHeight: 1.4 }}>{part.note}</div> : null}
          </div>
        );
      })}
      {spec.caption ? <div style={{ ...monoLabel(t, 24, "rgba(232,229,222,0.7)"), position: "absolute", bottom: 120, width: "100%", textAlign: "center",
        opacity: interpolate(frame, [22 + parts.length * step, 34 + parts.length * step], [0, 1], clamp) }}>{spec.caption}</div> : null}
    </AbsoluteFill>
  );
};

// ---------- message: a text arriving on a phone, with an optional verdict stamped on it ----------

const MessageScene: React.FC<{ spec: SceneSpec }> = ({ spec }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const sender = spec.items?.[0];
  const text = spec.caption ?? "";
  const phone = interpolate(frame, [0, 16], [0, 1], { ...clamp, easing: ease });
  const bubble = interpolate(frame, [16, 26], [0, 1], { ...clamp, easing: ease });
  const typed = Math.floor(interpolate(frame, [24, 24 + Math.min(40, text.length * 0.7)], [0, text.length], clamp));
  const land = 24 + Math.min(40, text.length * 0.7) + 14;
  const s = interpolate(frame, [land - 6, land], [1.6, 1], { ...clamp, easing: Easing.in(Easing.quad) });
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
      <Sfx name="blip" at={16} volume={0.35} />
      <Sfx name="typing" at={24} volume={0.2} frames={Math.min(40, text.length * 0.7)} />
      {spec.title ? <Sfx name="thud" at={land} volume={0.4} /> : null}
      <div style={{ width: 520, height: 900, borderRadius: 64, border: "3px solid rgba(232,229,222,0.25)", background: "rgba(21,23,26,0.94)",
        boxShadow: "0 40px 120px rgba(0,0,0,0.6)", opacity: phone, transform: `translateY(${(1 - phone) * 60}px)`, padding: "70px 34px", position: "relative" }}>
        <div style={{ position: "absolute", top: 22, left: 210, width: 100, height: 26, borderRadius: 20, background: "#0E1012" }} />
        <div style={{ display: "flex", alignItems: "center", gap: 16, borderBottom: "1px solid rgba(255,255,255,0.08)", paddingBottom: 24 }}>
          <div style={{ width: 64, height: 64, borderRadius: 32, background: "rgba(108,196,240,0.12)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Icon name={sender?.icon ?? "message"} size={34} color={t.accent2} />
          </div>
          <div>
            <div style={{ fontFamily: t.body, fontWeight: 600, fontSize: 30, color: t.text }}>{sender?.label ?? "Unknown"}</div>
            {sender?.note ? <div style={{ ...monoLabel(t, 16, t.muted), marginTop: 6 }}>{sender.note}</div> : null}
          </div>
        </div>
        <div style={{ marginTop: 40, maxWidth: 400, background: "rgba(232,229,222,0.10)", borderRadius: "26px 26px 26px 6px", padding: "22px 26px",
          fontFamily: t.body, fontSize: 31, lineHeight: 1.4, color: t.text, opacity: bubble, transform: `scale(${0.9 + 0.1 * bubble})`, transformOrigin: "left top" }}>
          {text.slice(0, typed)}
        </div>
      </div>
      {spec.title ? (
        <div style={{ position: "absolute", transform: `scale(${s}) rotate(-8deg)`, opacity: interpolate(frame, [land - 6, land - 2], [0, 1], clamp),
          border: `8px solid ${t.accent}`, borderRadius: 14, padding: "14px 50px 6px", background: "rgba(14,16,18,0.55)",
          boxShadow: `0 0 50px ${t.accent}44` }}>
          <div style={{ ...title(t, 120, t.accent), letterSpacing: 8 }}>{spec.title}</div>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

// ---------- redacted: a case document with lines blacked out (what we're not allowed to see) ----------

const RedactedScene: React.FC<{ spec: SceneSpec }> = ({ spec }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const lines = (spec.items ?? []).slice(0, 5);
  const page = interpolate(frame, [0, 16], [0, 1], { ...clamp, easing: ease });
  const step = 9;
  const land = 18 + lines.length * step + 10;
  const s = interpolate(frame, [land - 6, land], [1.6, 1], { ...clamp, easing: Easing.in(Easing.quad) });
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
      {lines.map((_, i) => <Sfx key={i} name="highlight" at={18 + i * step} volume={0.2} />)}
      {spec.title ? <Sfx name="thud" at={land} volume={0.4} /> : null}
      <div style={{ width: 1000, background: "#D6D0C2", filter: "brightness(0.82)", borderRadius: 4, padding: "60px 80px 70px",
        boxShadow: "0 40px 120px rgba(0,0,0,0.6)", opacity: page, transform: `translateY(${(1 - page) * 50}px) rotate(-1deg)` }}>
        <div style={{ ...monoLabel(t, 20, "#6E6A61"), borderBottom: "2px solid #24231F33", paddingBottom: 16, marginBottom: 34 }}>
          {spec.caption || "Case file"}
        </div>
        {lines.map((line, i) => {
          const cover = line.note === "redacted";
          const p = interpolate(frame, [18 + i * step, 26 + i * step], [0, 1], { ...clamp, easing: ease });
          return (
            <div key={i} style={{ position: "relative", fontFamily: t.mono, fontSize: 30, color: "#24231F", margin: "22px 0", lineHeight: 1.3 }}>
              <span style={{ opacity: cover ? 0.15 : 1 }}>{line.label}</span>
              {cover ? <div style={{ position: "absolute", left: 0, top: 2, height: "92%", width: `${100 * p}%`, background: "#121212" }} /> : null}
            </div>
          );
        })}
      </div>
      {spec.title ? (
        <div style={{ position: "absolute", right: 380, bottom: 210, transform: `scale(${s}) rotate(-7deg)`,
          opacity: interpolate(frame, [land - 6, land - 2], [0, 1], clamp), border: `7px solid ${t.accent}`, borderRadius: 12, padding: "12px 40px 4px" }}>
          <div style={{ ...title(t, 90, t.accent), letterSpacing: 6 }}>{spec.title}</div>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

export const SceneCard: React.FC<{ spec: SceneSpec; frames: number }> = ({ spec, frames }) => {
  const op = useInOut(frames, 8);
  const frame = useCurrentFrame();
  // A slow push-in keeps every scene alive while it holds (calm: 4% over the whole scene).
  const push = interpolate(frame, [0, Math.max(1, frames)], [1, 1.04], clamp);
  return (
    <AbsoluteFill style={{ opacity: op, transform: `scale(${push})` }}>
      <Sfx name="whoosh" volume={0.3} />
      {spec.type === "grid" ? <GridScene spec={spec} /> : null}
      {spec.type === "people" ? <PeopleScene spec={spec} /> : null}
      {spec.type === "flow" || spec.type === "icons" ? <RowScene spec={spec} frames={frames} /> : null}
      {spec.type === "stamp" ? <StampScene spec={spec} /> : null}
      {spec.type === "shift" ? <ShiftScene spec={spec} /> : null}
      {spec.type === "anatomy" ? <AnatomyScene spec={spec} /> : null}
      {spec.type === "message" ? <MessageScene spec={spec} /> : null}
      {spec.type === "redacted" ? <RedactedScene spec={spec} /> : null}
      {spec.type === "story" ? <StoryScene spec={spec} frames={frames} /> : null}
      <SourceTag text={spec.source} />
    </AbsoluteFill>
  );
};
