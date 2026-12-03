// The shape of video/scenes.json, written by pipeline/visuals.py.

export type Word = { start: number; text: string };
export type Caption = { start: number; end: number; text: string; words?: Word[] };
export type Chapter = { start: number; number: number; title: string };

export type ChartSpec = {
  kind: "bar" | "big_number" | "timeline" | "comparison" | "statement";
  title: string;
  subtitle?: string;
  labels: string[];
  values: number[];
  value_prefix?: string;
  value_suffix?: string;
  highlight?: number | null; // index of the bar or row to emphasise
  source: string;
};

export type Overlay =
  | { kind: "quote"; start: number; end: number; speaker: string; role?: string; text: string; source?: string }
  | { kind: "chart"; start: number; end: number; chart: ChartSpec }
  | { kind: "demo"; start: number; end: number; text: string };

export type Broll = { start: number; end: number; src: string; query?: string };

export type Scenes = {
  title: string;
  channel: string;
  style?: string; // evidence, midnight, casefile, newsprint or signal
  audio: string; // file name inside the public folder
  duration: number; // seconds
  captions: Caption[];
  chapters: Chapter[];
  overlays: Overlay[];
  broll?: Broll[];
};
