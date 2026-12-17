import React from "react";
import { Composition } from "remotion";
import { Main } from "./Main";
import { ChannelBanner, ChannelIcon, Thumbnail } from "./Brand";
import type { Scenes } from "./types";
import sample from "./sample-scenes.json";

const FPS = 30;

export const Root: React.FC = () => (
  <>
  <Composition id="ChannelIcon" component={ChannelIcon} width={800} height={800} fps={FPS} durationInFrames={1} />
  <Composition id="Thumbnail" component={Thumbnail as unknown as React.FC<Record<string, unknown>>} width={1280} height={720} fps={FPS} durationInFrames={1} defaultProps={{ variant: "number" }} />
  <Composition id="ChannelBanner" component={ChannelBanner} width={2560} height={1440} fps={FPS} durationInFrames={1} />
  <Composition
    id="Main"
    component={Main as unknown as React.FC<Record<string, unknown>>}
    width={1920}
    height={1080}
    fps={FPS}
    durationInFrames={FPS * 10}
    defaultProps={sample as unknown as Record<string, unknown>}
    calculateMetadata={({ props }) => ({
      durationInFrames: Math.max(1, Math.ceil((((props as unknown as Scenes).duration || 10) + ((props as unknown as Scenes).intro ?? 0) + ((props as unknown as Scenes).outro ?? 0)) * FPS)),
    })}
  />

  </>
);
