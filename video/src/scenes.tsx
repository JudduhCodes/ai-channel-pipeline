// Explainer scenes (Dec 7, after JD's Worth Knowing reference): a picture of the idea in each beat,
// full screen on the evidence desk. Count grids, rows of people, flows between icons, and stamps.
// Same rules as the rest of the look: cyan is data, red is the one thing that matters, calm motion.
import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";
import { Theme, useTheme } from "./theme";
import { ICONS } from "./icons";
import { Sfx, SourceTag, monoLabel, useInOut } from "./components";
import type { SceneItem, SceneSpec } from "./types";

const ease = Easing.bezier(0.16, 1, 0.3, 1);
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const Icon: React.FC<{ name: string; size: number; color: string; width?: number; style?: React.CSSProperties }> = ({
  name, size, color, width = 1.6, style,
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round"
    strokeLinejoin="round" style={style} dangerouslySetInnerHTML={{ __html: ICONS[name] ?? ICONS["question"] }} />
);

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
          const glow = on ? interpolate(frame, [light + (i / Math.max(lit, 1)) * 10, light + (i / Math.max(lit, 1)) * 10 + 8], [0, 1], clamp) : 0;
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
          const g = on ? interpolate(frame, [light + i * 2, light + i * 2 + 8], [0, 1], clamp) : 0;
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
  const ring = hi ? t.accent : t.accent2;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: size * 1.7, opacity: p,
      transform: `translateY(${(1 - p) * 26}px)` }}>
      <div style={{ position: "relative", width: size, height: size, borderRadius: size / 2, border: `2px solid ${ring}`,
        background: hi ? "rgba(229,72,77,0.10)" : "rgba(108,196,240,0.06)", display: "flex", alignItems: "center", justifyContent: "center",
        boxShadow: `0 0 ${hi ? 40 : 22}px ${ring}${hi ? "66" : "33"}` }}>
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
                      <line x1="0" y1="20" x2={92 * link} y2="20" stroke={t.accent2} strokeWidth="2" strokeDasharray="6 6" vectorEffect="non-scaling-stroke" />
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
        boxShadow: `0 0 50px ${t.accent}44, inset 0 0 30px ${t.accent}22` }}>
        <div style={{ ...title(t, size, t.accent), letterSpacing: 8, textShadow: `0 0 24px ${t.accent}66` }}>{spec.title}</div>
      </div>
      {spec.caption ? <div style={{ ...monoLabel(t, 26, "rgba(232,229,222,0.75)"), marginTop: 60, opacity: interpolate(frame, [land + 6, land + 18], [0, 1], clamp),
        textAlign: "center", maxWidth: 1300, lineHeight: 1.5 }}>{spec.caption}</div> : null}
    </AbsoluteFill>
  );
};

export const SceneCard: React.FC<{ spec: SceneSpec; frames: number }> = ({ spec, frames }) => {
  const op = useInOut(frames, 8);
  return (
    <AbsoluteFill style={{ opacity: op }}>
      <Sfx name="whoosh" volume={0.3} />
      {spec.type === "grid" ? <GridScene spec={spec} /> : null}
      {spec.type === "people" ? <PeopleScene spec={spec} /> : null}
      {spec.type === "flow" || spec.type === "icons" ? <RowScene spec={spec} frames={frames} /> : null}
      {spec.type === "stamp" ? <StampScene spec={spec} /> : null}
      <SourceTag text={spec.source} />
    </AbsoluteFill>
  );
};
