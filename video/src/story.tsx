// Story scenes (JD, Dec 8): the picture acts out what the narrator says, step by step, timed to the words.
// "Anthropic and OpenAI team up to make MiniDisc" -> two company icons enter, slide together, and MiniDisc pops out.
// Actors are icon nodes on the evidence desk; each step changes them (enter, move, merge, split, send, transform,
// crack, mark, grow, count, exit). Same rules as the rest of the look: cyan is data, red is the one thing that
// matters, calm motion.
import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { useTheme } from "./theme";
import { Sfx, monoLabel } from "./components";
import { Icon } from "./scenes";
import type { SceneSpec, StoryActor, StoryStep } from "./types";

const ease = Easing.bezier(0.16, 1, 0.3, 1);
const STEP = 20; // frames each step takes to play out
const Y = 500;

const SLOTS: Record<string, [number, number]> = {
  left: [520, Y], center: [960, Y], right: [1400, Y], "far-left": [300, Y], "far-right": [1620, Y],
  top: [960, 330], bottom: [960, 690], "top-left": [560, 330], "top-right": [1360, 330],
  "bottom-left": [560, 690], "bottom-right": [1360, 690],
};

type S = { x: number; y: number; o: number; s: number; red: boolean; badge?: string; crack: boolean; count?: string;
  shown: boolean; pinned: boolean; order: number; delay: number };
type Snap = Record<string, S>;

const ids = (v?: string | string[]) => (Array.isArray(v) ? v : (v ?? "").split(",")).map((x) => x.trim()).filter(Boolean);

// Where everyone stands after each step.
const plan = (actors: StoryActor[], steps: StoryStep[]) => {
  let order = 0;
  const first: Snap = {};
  for (const a of actors) first[a.id] = { x: 960, y: Y, o: 0, s: 0.6, red: false, crack: false, shown: false, pinned: false, order: 0, delay: 0 };
  const snaps: Snap[] = [first];
  const sends: { from: string; to: string; step: number; icon?: string }[] = [];
  const layout = (snap: Snap) => {
    const row = Object.entries(snap).filter(([, st]) => st.shown && !st.pinned).sort((a, b) => a[1].order - b[1].order);
    const n = row.length;
    const gap = n <= 1 ? 0 : Math.min(460, 1320 / (n - 1));
    row.forEach(([, st], i) => { st.x = 960 + (i - (n - 1) / 2) * gap; st.y = Y; });
  };
  // Two icons must never sit on top of each other (JD, Dec 16: "auction" and "chats" overlapped into one blur).
  // An actor that moves onto another one is taken in by it (it fades into it and the target pulses);
  // anyone else who lands too close is pushed aside.
  const MIN_GAP = 360;
  const pushed = new Set<S>();
  const separate = (snap: Snap, movers: string[], newcomers: string[]) => {
    for (let pass = 0; pass < 4; pass++) {
      const shown = Object.entries(snap).filter(([, st]) => st.shown);
      let moved = false;
      for (let i = 0; i < shown.length; i++) {
        for (let j = i + 1; j < shown.length; j++) {
          const [ida, a] = shown[i], [idb, b] = shown[j];
          if (!a.shown || !b.shown) continue;
          if (Math.abs(a.x - b.x) >= MIN_GAP || Math.abs(a.y - b.y) >= 300) continue; // an icon plus its label is ~280 px tall
          const aMoved = movers.includes(ida), bMoved = movers.includes(idb);
          if (aMoved !== bMoved) {
            const [gone, stay] = aMoved ? [a, b] : [b, a];
            Object.assign(gone, { x: stay.x, y: stay.y, o: 0, s: 0.5, shown: false });
            stay.s = Math.max(stay.s, 1.12);
          } else {
            const [fix, push] = newcomers.includes(ida) && !newcomers.includes(idb) ? [b, a] : [a, b];
            const dir = push.x > fix.x || (push.x === fix.x && fix.x <= 960) ? 1 : -1;
            push.x = fix.x + dir * MIN_GAP;
            if (push.x < 240 || push.x > 1680) push.x = fix.x - dir * MIN_GAP;
            push.y = fix.y; // side by side, not one stacked over the other
            push.pinned = true;
            pushed.add(push);
          }
          moved = true;
        }
      }
      if (!moved) break;
    }
  };
  const show = (st: S, delay = 0) => { if (!st.shown) st.order = ++order; st.shown = true; st.o = 1; st.s = 1; st.delay = delay; };
  steps.forEach((step, k) => {
    const prev = snaps[snaps.length - 1];
    const snap: Snap = {};
    for (const [id, st] of Object.entries(prev)) snap[id] = { ...st, delay: 0 };
    const who = ids(step.actors).filter((id) => snap[id]);
    const into = ids(step.into).filter((id) => snap[id]);
    const slot = step.to && SLOTS[step.to] ? SLOTS[step.to] : null;
    switch (step.action) {
      case "enter":
        who.forEach((id, i) => { show(snap[id], i * 4); if (slot) { snap[id].pinned = true; [snap[id].x, snap[id].y] = slot; } });
        break;
      case "move":
        who.forEach((id) => { if (slot) { snap[id].pinned = true; [snap[id].x, snap[id].y] = slot; } });
        break;
      case "merge": {
        const pts = who.map((id) => prev[id]).filter((st) => st.shown);
        const cx = slot ? slot[0] : pts.length ? pts.reduce((a, st) => a + st.x, 0) / pts.length : 960;
        const cy = slot ? slot[1] : Y;
        who.forEach((id) => { Object.assign(snap[id], { x: cx, y: cy, o: 0, s: 0.5, shown: false }); });
        into.forEach((id) => { show(snap[id], 10); Object.assign(snap[id], { x: cx, y: cy, pinned: !!slot || true }); });
        break;
      }
      case "split": {
        const src = who[0] ? prev[who[0]] : undefined;
        if (who[0]) Object.assign(snap[who[0]], { o: 0, s: 0.6, shown: false });
        into.forEach((id, i) => { show(snap[id], 4 + i * 4); if (src) { snap[id].x = src.x; snap[id].y = src.y; } snap[id].pinned = false; });
        break;
      }
      case "transform": {
        const src = who[0] ? prev[who[0]] : undefined;
        if (who[0]) Object.assign(snap[who[0]], { o: 0, s: 0.7, shown: false });
        into.forEach((id) => { show(snap[id], 8); if (src) Object.assign(snap[id], { x: src.x, y: src.y, pinned: src.pinned, order: src.order }); });
        break;
      }
      case "send":
        if (who[0] && into[0]) sends.push({ from: who[0], to: into[0], step: k, icon: step.badge || undefined });
        break;
      case "crack": who.forEach((id) => { snap[id].crack = true; snap[id].red = true; }); break;
      case "mark": who.forEach((id) => { snap[id].badge = step.badge || "check"; if (["x", "warning"].includes(step.badge ?? "")) snap[id].red = true; }); break;
      case "grow": who.forEach((id) => { snap[id].s = 1.3; snap[id].red = true; }); break;
      case "count": who.forEach((id) => { snap[id].count = step.text; }); break;
      case "exit": who.forEach((id) => { Object.assign(snap[id], { o: 0, s: 0.8, y: snap[id].y + 60, shown: false }); }); break;
    }
    // Anything merged or transformed into a spot stays there; everyone else spreads evenly across the row.
    if (step.action === "merge" && !slot) into.forEach((id) => { snap[id].pinned = false; });
    layout(snap);
    pushed.clear();
    separate(snap, step.action === "move" ? who : [], who);
    // Whoever is left on stage in one line sits in the middle of the screen, not up under the title.
    const on = Object.values(snap).filter((st) => st.shown);
    if (on.length && on.every((st) => st.y === on[0].y) && on[0].y !== Y) on.forEach((st) => { st.y = Y; });
    if (on.length === 1) { on[0].x = 960; on[0].y = Y; } // a lone icon always sits in the middle
    // Any line where two icons are still too close is re-spaced evenly across the screen, so everyone fits.
    const lines = new Map<number, S[]>();
    on.forEach((st) => { const k = Math.round(st.y / 50); lines.set(k, [...(lines.get(k) ?? []), st]); });
    lines.forEach((line) => {
      line.sort((a, b) => a.x - b.x);
      const crowded = line.some((st, i) => i > 0 && st.x - line[i - 1].x < MIN_GAP - 1);
      const gaps = line.slice(1).map((st, i) => st.x - line[i].x);
      const uneven = gaps.length >= 2 && Math.max(...gaps) > 1.35 * Math.min(...gaps);
      if (!crowded && uneven) {
        // three or more on one line are spaced evenly (JD's "Who is watching?" had two bunched left, one far right)
        const gap = Math.min(460, 1320 / (line.length - 1));
        line.forEach((st, i) => { st.x = 960 + (i - (line.length - 1) / 2) * gap; });
        return;
      }
      if (!crowded) {
        // a line someone was pushed into is re-centred, so it doesn't hang off to one side
        if (line.length > 1 && line.some((st) => pushed.has(st))) {
          const shift = 960 - (line[0].x + line[line.length - 1].x) / 2;
          line.forEach((st) => { st.x += shift; });
        }
        return;
      }
      const gap = Math.min(460, 1320 / (line.length - 1));
      line.forEach((st, i) => { st.x = 960 + (i - (line.length - 1) / 2) * gap; st.pinned = true; });
    });
    snaps.push(snap);
  });
  return { snaps, sends };
};

const lerp = (a: number, b: number, p: number) => a + (b - a) * p;

export const StoryScene: React.FC<{ spec: SceneSpec; frames: number }> = ({ spec, frames }) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const actors = spec.actors ?? [];
  const steps = spec.steps ?? [];
  const { snaps, sends } = React.useMemo(() => plan(actors, steps), [JSON.stringify(actors), JSON.stringify(steps)]);
  // When each step starts: the planner's times (from the narrator's words), else evenly spread.
  const at = steps.map((_, k) => {
    const sec = spec.times?.[k];
    return sec !== undefined && sec !== null ? Math.round(sec * fps) : Math.round(8 + (k * Math.max(24, frames - 50)) / Math.max(1, steps.length));
  });
  const stepNow = at.filter((f) => f <= frame).length - 1; // -1 = before the first step
  const n = actors.length;
  const size = n <= 3 ? 180 : n <= 5 ? 150 : 120;
  const head = interpolate(frame, [0, 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
  const caption = [...steps.slice(0, stepNow + 1)].reverse().find((s) => s.text && s.action !== "count")?.text;
  const capStep = steps.slice(0, stepNow + 1).map((s, k) => (s.text && s.action !== "count" ? k : -1)).filter((k) => k >= 0).pop() ?? -1;

  const stateOf = (id: string): S => {
    if (stepNow < 0) return snaps[0][id];
    const a = snaps[stepNow][id], b = snaps[stepNow + 1][id];
    const p = interpolate(frame, [at[stepNow] + b.delay, at[stepNow] + b.delay + STEP], [0, 1],
      { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
    return { ...b, x: lerp(a.x, b.x, p), y: lerp(a.y, b.y, p), o: lerp(a.o, b.o, p), s: lerp(a.s, b.s, p),
      red: p > 0.5 ? b.red : a.red, crack: p > 0.3 ? b.crack : a.crack, badge: p > 0.5 ? b.badge : a.badge };
  };
  const posAt = (id: string, k: number) => snaps[k + 1][id];
  // The path a sent item takes, from the sender's edge to the receiver's edge. If another icon stands in the
  // way, the path arcs over it instead of running through it (JD, Dec 16: "Disney took the team").
  const route = (from: string, to: string, k: number) => {
    const a = posAt(from, k), b = posAt(to, k);
    if (!a || !b) return null;
    const r = size / 2 + 40;
    const blocked = Object.entries(snaps[k + 1]).some(([id, st]) => {
      if (id === from || id === to || !st.shown) return false;
      const vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy || 1;
      const u = ((st.x - a.x) * vx + (st.y - a.y) * vy) / l2;
      if (u <= 0.05 || u >= 0.95) return false;
      return Math.hypot(a.x + u * vx - st.x, a.y + u * vy - st.y) < size * 0.9;
    });
    const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2 - (blocked ? size * 1.6 : 0);
    const dir = (px: number, py: number, qx: number, qy: number) => { const l = Math.hypot(qx - px, qy - py) || 1; return [(qx - px) / l, (qy - py) / l]; };
    const [ux, uy] = blocked ? dir(a.x, a.y, cx, cy) : dir(a.x, a.y, b.x, b.y);
    const [wx, wy] = blocked ? dir(b.x, b.y, cx, cy) : dir(b.x, b.y, a.x, a.y);
    const x1 = a.x + ux * r, y1 = a.y + uy * r, x2 = b.x + wx * r, y2 = b.y + wy * r;
    const pt = (u: number): [number, number] => blocked
      ? [(1 - u) ** 2 * x1 + 2 * (1 - u) * u * cx + u * u * x2, (1 - u) ** 2 * y1 + 2 * (1 - u) * u * cy + u * u * y2]
      : [lerp(x1, x2, u), lerp(y1, y2, u)];
    const edge: [number, number] = [b.x + wx * (size / 2), b.y + wy * (size / 2)];
    return { a, b, pt, edge };
  };

  return (
    <AbsoluteFill>
      {steps.map((s, k) => {
        const name = s.action === "enter" || s.action === "split" ? "blip" : s.action === "crack" || s.action === "grow" || (s.action === "mark" && s.badge !== "check")
          ? "thud" : s.action === "mark" ? "check" : s.action === "exit" ? "swish-out" : "whoosh";
        return <Sfx key={k} name={name} at={at[k]} volume={name === "thud" ? 0.35 : 0.25} />;
      })}
      {steps.map((s, k) => (s.action === "merge" || s.action === "transform") ? <Sfx key={`m${k}`} name="thud" at={at[k] + 12} volume={0.3} /> : null)}
      {spec.title ? <div style={{ position: "absolute", top: 120, width: "100%", textAlign: "center", opacity: head,
        fontFamily: t.display, fontWeight: 700, fontSize: 70, textTransform: "uppercase", letterSpacing: 2, color: t.text }}>{spec.title}</div> : null}

      {/* things sent from one actor to another: a dashed path, and a token travelling along it */}
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
        {sends.map((sd, i) => {
          if (stepNow < sd.step) return null;
          const rt = route(sd.from, sd.to, sd.step);
          if (!rt) return null;
          const p = interpolate(frame, [at[sd.step], at[sd.step] + 26], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.cubic) });
          const pts = Array.from({ length: 25 }, (_, j) => rt.pt((j / 24) * p));
          return (
            <path key={i} d={pts.map(([x, y], j) => `${j ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ")} fill="none" stroke={t.accent2}
              strokeWidth={2.5} strokeDasharray="8 8" strokeDashoffset={-frame * 0.8}
              opacity={(p >= 1 ? 0.55 : 0.9) * (stepNow > sd.step ? interpolate(frame, [at[stepNow], at[stepNow] + 14], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 1)} />
          );
        })}
      </svg>
      {/* the item travelling: it pops out of the sender's edge, flies along the path, then is taken in at the
          receiver's edge (shrinks and fades as it enters) while a ripple shows the receiver got it.
          JD, Dec 16: it used to appear on top of the sender and vanish on top of the receiver. */}
      {sends.map((sd, i) => {
        if (stepNow < sd.step) return null;
        const rt = route(sd.from, sd.to, sd.step);
        if (!rt) return null;
        const b = rt.b;
        const f = frame - at[sd.step];
        const pop = interpolate(f, [0, 9], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.back(1.6)) });
        const go = interpolate(f, [6, 32], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.cubic) });
        const inn = interpolate(f, [32, 42], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.in(Easing.cubic) });
        const ripple = interpolate(f, [34, 58], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
        if (f < 0 || ripple >= 1) return null;
        const [ex2, ey2] = rt.pt(1);
        const [x, y] = inn > 0 ? [lerp(ex2, rt.edge[0], inn), lerp(ey2, rt.edge[1], inn)] : rt.pt(go);
        const sc = pop * (1 - inn * 0.85);
        return (
          <React.Fragment key={i}>
            {inn < 1 ? (
              <div style={{ position: "absolute", left: x - 34, top: y - 34, width: 68, height: 68, borderRadius: 34, opacity: Math.min(pop, 1 - inn),
                transform: `scale(${sc})`, background: "rgba(14,16,18,0.92)", border: `2px solid ${t.accent2}`, display: "flex",
                alignItems: "center", justifyContent: "center", boxShadow: `0 0 24px ${t.accent2}88` }}>
                <Icon name={sd.icon ?? "document"} size={36} color={t.accent2} />
              </div>
            ) : null}
            {ripple > 0 ? (
              <div style={{ position: "absolute", left: b.x - size / 2 - 50 * ripple, top: b.y - size / 2 - 50 * ripple,
                width: size + 100 * ripple, height: size + 100 * ripple, borderRadius: size * 2, border: `3px solid ${t.accent2}`,
                opacity: 1 - ripple, boxShadow: `0 0 28px ${t.accent2}aa, inset 0 0 18px ${t.accent2}55` }} />
            ) : null}
          </React.Fragment>
        );
      })}
      {sends.map((sd, i) => <Sfx key={`in${i}`} name="blip" at={at[sd.step] + 34} volume={0.22} />)}

      {actors.map((actor) => {
        const st = stateOf(actor.id);
        if (st.o <= 0.01) return null;
        const ring = st.red ? t.accent : t.accent2;
        const crackAt = steps.findIndex((s, k) => s.action === "crack" && ids(s.actors).includes(actor.id) && k <= stepNow);
        const shake = crackAt >= 0 ? Math.sin((frame - at[crackAt]) * 1.9) * Math.max(0, 10 - (frame - at[crackAt]) * 0.6) : 0;
        const breathe = st.red ? 0.6 + 0.4 * (0.5 + 0.5 * Math.sin(frame / 8)) : 1;
        return (
          <div key={actor.id} style={{ position: "absolute", left: st.x - size + shake, top: st.y - size / 2, width: size * 2, opacity: st.o,
            transform: `scale(${st.s})`, display: "flex", flexDirection: "column", alignItems: "center" }}>
            <div style={{ position: "relative", width: size, height: size, borderRadius: size, border: `2.5px solid ${ring}`,
              background: st.red ? "rgba(229,72,77,0.12)" : "rgba(108,196,240,0.07)", display: "flex", alignItems: "center", justifyContent: "center",
              boxShadow: `0 0 ${st.red ? 30 + 30 * breathe : 24}px ${ring}${st.red ? "77" : "33"}` }}>
              <Icon name={actor.icon} size={size * 0.5} color={st.red ? t.text : t.accent2} />
              {st.crack ? (
                <svg width={size} height={size} viewBox="0 0 100 100" style={{ position: "absolute", inset: 0 }}>
                  <path d="M52 4 L44 30 L58 44 L42 64 L56 78 L48 96" fill="none" stroke={t.accent} strokeWidth={3.5} strokeLinejoin="round"
                    style={{ filter: `drop-shadow(0 0 6px ${t.accent})` }} />
                </svg>
              ) : null}
              {st.badge ? (
                <div style={{ position: "absolute", right: -8, top: -8, width: size * 0.34, height: size * 0.34, borderRadius: size,
                  background: st.badge === "check" || st.badge === "lock" ? t.accent2 : t.accent, display: "flex", alignItems: "center", justifyContent: "center",
                  boxShadow: `0 0 20px ${st.badge === "check" || st.badge === "lock" ? t.accent2 : t.accent}` }}>
                  <Icon name={st.badge} size={size * 0.2} color="#0E1012" width={2.6} />
                </div>
              ) : null}
            </div>
            <div style={{ fontFamily: t.display, fontWeight: 700, fontSize: Math.max(30, size * 0.24), textTransform: "uppercase", letterSpacing: 1.5,
              color: st.red ? t.text : "rgba(232,229,222,0.92)", marginTop: 22, textAlign: "center", lineHeight: 1 }}>{actor.label}</div>
            {st.count ? <div style={{ fontFamily: t.display, fontWeight: 700, fontSize: size * 0.4, color: t.accent, marginTop: 8,
              textShadow: `0 0 24px ${t.accent}77` }}>{st.count}</div> : null}
            {actor.note && !st.count ? <div style={{ ...monoLabel(t, 19, t.muted), marginTop: 10, textAlign: "center" }}>{actor.note}</div> : null}
          </div>
        );
      })}

      {caption ? (
        <div style={{ ...monoLabel(t, 26, "rgba(232,229,222,0.78)"), position: "absolute", bottom: 150, width: "100%", textAlign: "center",
          opacity: interpolate(frame, [at[capStep] + 6, at[capStep] + 18], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) }}>{caption}</div>
      ) : null}
    </AbsoluteFill>
  );
};
