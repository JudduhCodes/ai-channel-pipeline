import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { ArticleCard, KeyCallout, OutroCard, PostCard, Soundbite, Background, Dither, CaptionText, IntroCard, SfxProvider, DemoReplay, Hud, ChapterCard, ChartCard, DemoCard, Footage, QuoteCard } from "./components";
import { ThemeProvider, themes } from "./theme";
import { SceneCard } from "./scenes";
import type { Scenes } from "./types";

const CHAPTER_CARD_SECONDS = 2.5;

const Video: React.FC<Scenes> = (props) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const f = (s: number) => Math.round(s * fps);
  const theme = themes[props.style ?? ""] ?? themes.evidence;

  const overlayNow = props.overlays.some((o) => t >= o.start && t < o.end);
  const footageNow = (props.broll ?? []).some((b) => t >= b.start && t < b.end);
  const chapterNow = props.chapters.some((c) => c.number > 0 && t >= c.start && t < c.start + (c.card ?? CHAPTER_CARD_SECONDS));
  const caption = props.captions.find((c) => t >= c.start && t < c.end && !c.hide);
  // Keyword mode: subtitles only inside the pauses the planner picked (never a flash between graphics).
  const inWindow = !props.caption_windows || props.caption_windows.some(([a, b]) => t >= a && t < b);
  // Small captions at the bottom while a graphic (or windowed footage) is up, big ones otherwise.
  // Decided once per caption, so a caption never jumps between the two sizes while it is on screen.
  const smallForFootage = theme.footage === "photo" || theme.footage === "window";
  const busy = (a: number, b: number) =>
    props.overlays.some((o) => o.start < b - 0.05 && o.end > a + 0.05) ||
    (smallForFootage && (props.broll ?? []).some((x) => x.start < b - 0.05 && x.end > a + 0.05));
  const compact = caption ? busy(caption.start, caption.end) : overlayNow || (footageNow && smallForFootage);
  const chapter = [...props.chapters].reverse().find((c) => t >= c.start);

  return (
    <AbsoluteFill style={{ backgroundColor: theme.base }}>
      <Background />
      <Hud chapter={chapter} channel={props.channel} />
      {props.audio && !props.pieces ? <Audio src={staticFile(props.audio)} /> : null}
      {props.audio && props.pieces ? props.pieces.map((p, i) => (
        <Sequence key={`a${i}`} from={f(p.at)} durationInFrames={Math.max(1, f(p.to) - f(p.from))} layout="none">
          <Audio src={staticFile(props.audio)} startFrom={f(p.from)} endAt={f(p.to)} />
        </Sequence>
      )) : null}

      {(props.broll ?? []).map((b, i) => {
        const frames = Math.max(1, f(b.end) - f(b.start));
        return (
          <Sequence key={`b${i}`} from={f(b.start)} durationInFrames={frames} layout="none">
            <Footage src={b.src} frames={frames} />
          </Sequence>
        );
      })}

      {props.overlays.map((o, i) => {
        const frames = Math.max(1, f(o.end) - f(o.start));
        return (
          <Sequence key={i} from={f(o.start)} durationInFrames={frames} layout="none">
            <PushIn frames={frames} on={!(o.kind === "scene" || o.kind === "soundbite" || o.kind === "demo")}>
              {o.kind === "quote" ? <QuoteCard speaker={o.speaker} role={o.role} text={o.text} source={o.source} frames={frames} /> : null}
              {o.kind === "chart" ? <ChartCard spec={o.chart} frames={frames} /> : null}
              {o.kind === "key" ? <KeyCallout text={o.text} frames={frames} /> : null}
              {o.kind === "scene" ? <SceneCard spec={o.scene} frames={frames} /> : null}
              {o.kind === "post" ? <PostCard author={o.author} handle={o.handle} date={o.date} text={o.text} highlight={o.highlight} source={o.source} frames={frames} /> : null}
              {o.kind === "soundbite" ? <Soundbite src={o.src} speaker={o.speaker} role={o.role} text={o.text} source={o.source} frames={frames} /> : null}
              {o.kind === "article" ? <ArticleCard outlet={o.outlet} headline={o.headline} date={o.date} highlight={o.highlight} source={o.source} frames={frames} /> : null}
              {o.kind === "demo" ? (o.demo ? <DemoReplay demo={o.demo} frames={frames} /> : <DemoCard text={o.text} frames={frames} />) : null}
            </PushIn>
          </Sequence>
        );
      })}

      {caption && !chapterNow && !(props.captions_mode === "keywords" && (overlayNow || footageNow || !inWindow)) ? (
        <Sequence key={`c${caption.start}`} from={f(caption.start)} durationInFrames={Math.max(1, f(caption.end) - f(caption.start))} layout="none">
          <CaptionText caption={caption} time={t} compact={compact} overFootage={footageNow && !overlayNow} />
        </Sequence>
      ) : null}

      {props.chapters
        .filter((c) => c.number > 0)
        .map((c) => (
          <Sequence key={`ch${c.number}`} from={f(c.start)} durationInFrames={f(c.card ?? CHAPTER_CARD_SECONDS)} layout="none">
            <ChapterCard number={c.number} title={c.title} frames={f(c.card ?? CHAPTER_CARD_SECONDS)} />
          </Sequence>
        ))}
      <Dither />
    </AbsoluteFill>
  );
};

// The title intro plays first; everything timed to the narration starts after it.
// Every held card drifts closer, slowly (4% over its whole time on screen), so nothing sits dead still.
const PushIn: React.FC<{ frames: number; on: boolean; children: React.ReactNode }> = ({ frames, on, children }) => {
  const frame = useCurrentFrame();
  const s = on ? 1 + 0.04 * Math.min(1, frame / Math.max(1, frames)) : 1;
  return <AbsoluteFill style={on ? { transform: `scale(${s})` } : undefined}>{children}</AbsoluteFill>;
};

export const Main: React.FC<Scenes> = (props) => {
  const { fps } = useVideoConfig();
  const intro = Math.round((props.intro ?? 0) * fps);
  const outro = Math.round((props.outro ?? 0) * fps);
  const body = Math.round(props.duration * fps);
  return (
    <ThemeProvider id={props.style}>
      <SfxProvider value={props.sfx ?? 0}>
      {intro ? (
        <Sequence durationInFrames={intro} layout="none">
          <IntroScreen {...props} frames={intro} />
        </Sequence>
      ) : null}
      <Sequence from={intro} durationInFrames={body} layout="none">
        <Video {...props} />
      </Sequence>
      {props.title_at !== undefined && props.title_seconds ? (
        <Sequence from={intro + Math.round(props.title_at * fps)} durationInFrames={Math.round(props.title_seconds * fps)} layout="none">
          <IntroScreen {...props} frames={Math.round(props.title_seconds * fps)} />
        </Sequence>
      ) : null}
      {outro ? (
        <Sequence from={intro + body} durationInFrames={outro} layout="none">
          <OutroScreen {...props} frames={outro} />
        </Sequence>
      ) : null}
      </SfxProvider>
    </ThemeProvider>
  );
};

const OutroScreen: React.FC<Scenes & { frames: number }> = ({ channel, style, frames }) => {
  const theme = themes[style ?? ""] ?? themes.evidence;
  return (
    <AbsoluteFill style={{ backgroundColor: theme.base }}>
      <Background />
      <Hud channel={channel} />
      <OutroCard frames={frames} />
      <Dither />
    </AbsoluteFill>
  );
};

const IntroScreen: React.FC<Scenes & { frames: number }> = ({ title, channel, style, frames }) => {
  const theme = themes[style ?? ""] ?? themes.evidence;
  return (
    <AbsoluteFill style={{ backgroundColor: theme.base }}>
      <Background />
      <Hud channel={channel} />
      <IntroCard title={title} frames={frames} />
      <Dither />
    </AbsoluteFill>
  );
};
