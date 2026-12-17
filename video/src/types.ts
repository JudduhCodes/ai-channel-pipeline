// The shape of video/scenes.json, written by pipeline/visuals.py.

export type Word = { start: number; text: string };
export type Caption = { start: number; end: number; text: string; words?: Word[]; hide?: boolean };
export type Chapter = { start: number; number: number; title: string; card?: number };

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

// An explainer scene: a picture of the idea, not a chart (video/src/scenes.tsx).
export type SceneItem = { icon: string; label: string; note?: string };
export type StoryActor = { id: string; icon: string; label: string; note?: string };
export type StoryStep = {
  action: "enter" | "move" | "merge" | "split" | "send" | "transform" | "crack" | "mark" | "grow" | "count" | "exit";
  actors?: string[]; // ids of the actors that act
  into?: string[]; // merge/split/transform: the new actor(s); send: who receives
  to?: string; // a spot: left, center, right, far-left, far-right, top, bottom, top-left, top-right, bottom-left, bottom-right
  badge?: string; // mark: the badge icon; send: the icon that travels
  text?: string; // a caption line from this step on (count: the number shown)
  cue?: string; // the narrator's word this step lands on
};
export type SceneSpec = {
  type: "grid" | "people" | "flow" | "icons" | "stamp" | "shift" | "anatomy" | "message" | "redacted" | "story";
  actors?: StoryActor[];
  steps?: StoryStep[];
  times?: (number | null)[]; // story: seconds from the scene's start when each step lands (from the cue words)
  title?: string;
  caption?: string;
  items?: SceneItem[];
  total?: number; // grid and people: how many in all
  lit?: number; // grid and people: how many light up in red
  highlight?: number | null; // flow and icons: the item that matters (turns red)
  mark?: string | null; // flow and icons: small icon badge on the highlighted item, e.g. "warning" or "x"
  sep?: "arrow" | "vs" | "plus" | "none";
  source?: string;
};

export type Overlay =
  | { kind: "scene"; start: number; end: number; scene: SceneSpec }
  | { kind: "quote"; start: number; end: number; speaker: string; role?: string; text: string; source?: string }
  | { kind: "chart"; start: number; end: number; chart: ChartSpec }
  | { kind: "demo"; start: number; end: number; text: string; demo?: DemoResult }
  | { kind: "article"; start: number; end: number; outlet: string; headline: string; date?: string; highlight?: string; source?: string }
  | { kind: "key"; start: number; end: number; text: string }
  | { kind: "post"; start: number; end: number; author: string; handle?: string; date?: string; text: string; highlight?: string; source?: string }
  | { kind: "soundbite"; start: number; end: number; src?: string; speaker: string; role?: string; text: string; source?: string };

// Narration is cut at title cards and soundbites: each piece plays from `from` to `to` in narration.mp3, starting at `at` in the video.
export type AudioPiece = { at: number; from: number; to: number };

// A real test run by `python -m pipeline demo`, replayed on screen.
export type DemoTask = {
  label: string;
  version: "clean" | "messy";
  human_minutes: number;
  prompt: string;
  output: string;
  seconds: number;
  cost: number;
  checks: { item: string; passed: boolean }[];
  send: boolean | null;
  verdict_by?: string; // "JD" or "AI reviewer"
};
export type DemoResult = { title: string; job: string; model: string; tasks: DemoTask[] };

export type Broll = { start: number; end: number; src: string; query?: string };

export type Scenes = {
  title: string;
  channel: string;
  style?: string; // evidence, midnight, casefile, newsprint or signal
  audio: string; // file name inside the public folder
  duration: number; // seconds
  intro?: number; // seconds of title card before the narration starts
  title_at?: number; // where the title card sits (after the hook line); with it, intro is 0 and times already include the card
  title_seconds?: number;
  pieces?: AudioPiece[];
  captions_mode?: "full" | "keywords"; // keywords: no subtitles while a graphic or footage is up
  outro?: number; // seconds of end screen after the narration (room for YouTube's end screen)
  sfx?: number; // sound effect level, 0 (off) to 1
  captions: Caption[];
  caption_windows?: [number, number][];
  chapters: Chapter[];
  overlays: Overlay[];
  broll?: Broll[];
};
