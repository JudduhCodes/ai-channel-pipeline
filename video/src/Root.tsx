import React from "react";
import { Composition } from "remotion";
import { Main } from "./Main";
import type { Scenes } from "./types";
import sample from "./sample-scenes.json";

const FPS = 30;

export const Root: React.FC = () => (
  <Composition
    id="Main"
    component={Main as unknown as React.FC<Record<string, unknown>>}
    width={1920}
    height={1080}
    fps={FPS}
    durationInFrames={FPS * 10}
    defaultProps={sample as unknown as Record<string, unknown>}
    calculateMetadata={({ props }) => ({
      durationInFrames: Math.max(1, Math.ceil((((props as unknown as Scenes).duration || 10) + ((props as unknown as Scenes).intro ?? 0)) * FPS)),
    })}
  />
);
