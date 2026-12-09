---
name: evidence-style
description: The channel's visual brand ("Evidence", a dark case file). Use before changing anything in video/, adding a chart or scene type, designing thumbnails or Shorts graphics, or reviewing how a render looks.
---

# Evidence: the channel's look

JD picked this look on Dec 3, 2026, from three reference screenshots. They are in
`docs/brand/references/`, and `docs/brand/evidence-sheet.jpg` shows six frames of the approved result.
Look at both before you design anything new. New work should look like it came from the same video.

The idea: **every video is a case being laid out on a dark desk.** Data comes up in app windows,
people's words come up as transcripts on paper, and chapters are exhibits.

## Where it lives

- `video/src/theme.ts`: the `evidence` theme holds every color and font. Change values there, never inline.
- `video/src/components.tsx`: each component has an `t.id === "evidence"` branch. `Window`, `Brackets`,
  `Hud` and `monoLabel` are the building blocks; reuse them.
- `config/channel.yaml` → `brand: style: "evidence"` makes every render use it. Nothing else is needed
  for a new video: `python -m pipeline visuals <run>` applies the look automatically.

## Tokens

| Role | Value |
|---|---|
| Background | `#0E1012`, a 96px grid at 3.5% white, a small `+` crosshair every 384px, a dark vignette |
| Text / muted | `#E8E5DE` / `#7E838A` |
| Data (cyan) | `#6CC4F0`, with a soft glow on big numbers |
| The one thing that matters (red) | `#E5484D` |
| Window | `rgba(21,23,26,0.94)`, 1px border at 10% white, radius 6, a title bar with a green dot, a lowercase tag and a fake file name |
| Paper | `#D6D0C2` with ink `#24231F`, used only for quotes |
| Headlines and numbers | Barlow Condensed 700, capitals |
| Labels, dates, sources, file names | JetBrains Mono, small, capitals, wide letter spacing |
| Captions and sentences | IBM Plex Sans 600 |

## Rules

1. **Cyan is data, red is the point.** At most one red item on screen at a time: the highlighted bar,
   the key date, the "Verified" stamp. Everything else is cyan, white or grey. No new colors.
2. **Pick the container by what the thing is.** Numbers, charts, timelines, demos and footage go in a
   `Window`. A person's words go on the paper transcript. Chapter openers are "Exhibit A, B…" inside brackets.
3. **Every number has a source line** (`SourceTag`): a cyan bar, then "Source · …" in mono.
4. **The frame stays on.** The `Hud` (blinking red dot "On record", the current exhibit at top right,
   corner brackets) is on every frame.
5. **Calm motion.** One entrance per element (spring, about 0.6s), numbers count up, bars grow, quotes and
   exhibit labels type out, a stamp lands last. No bounces, spins, whip pans or flashy transitions.
6. **Easy on the eyes.** Keep it dark. Paper is dimmed, never white. Nothing bright fills the screen.
7. **Every video opens on the title card** (`IntroCard`): "Case file opened" types out, the title comes up in
   brackets, then it fades into the narration. Length is `brand: intro_seconds` (3) in `config/channel.yaml`.
8. **Every video ends on the outro** (`OutroCard`): "Case closed" types out, then two empty 16:9 frames
   (720x405 at x 180 and 1020, y 330) and a 200px circle (centre 960,880) where YouTube's end screen videos and
   subscribe button go. Length is `brand: outro_seconds` (20, YouTube's maximum end screen length).
9. **Since Dec 7 2026 (after JD's Worth Knowing reference): no subtitles while a graphic or footage is up**
   (`brand: captions: "keywords"`). The words that matter come up as a `KeyCallout` (two to four huge words, last one
   cyan). The hook line plays before the title card (`brand: title_after_hook`). Real posts show as a `PostCard`
   (plain dark card, initials avatar, red underline sweep, no platform logos). Short real-voice clips play full screen
   as a `Soundbite` with a lower third (name, role · source); the narration pauses for them. Something new on screen
   every 15 to 20 seconds; footage cuts at least every 5 seconds.
10. Captions (when shown): the sentence being read, with unsaid words dimmed. They sit big on the left when the
   screen is empty, and small at the bottom under a window.

This look deliberately uses a near-black background, mono labels and capital-letter labels. Generic design
advice (including the `frontend-design` skill) calls those defaults. Here they are JD's brief, so keep them.
Use that advice for *new* things, such as thumbnails, without breaking these rules.

## Explainer scenes (Dec 7, JD: "more on-screen graphics that visualize what is being explained")

`SceneCard` in `video/src/scenes.tsx`, full screen on the desk, no window: `grid` (a share as tiles, the lit ones red),
`people` (a share as person icons), `flow` (two to four icons in circles joined by dashed arrows, the step that matters
in red with a small badge), `icons` (side by side, "vs", "+" or a plain list) and `stamp` (a red verdict that lands last,
rotated -5°). Icons are a curated Lucide set (ISC) in `video/src/icons.ts`; add new ones from lucide-static there.
Script marker: `[SCENE: <type>: <what it shows>]`; `prompts/scenes.md` turns it into a spec (numbers only from the
research pack, cached in `video/scene-specs.json`). Scripts are written picture-first, something new every 8 to 12 s.

## News clippings

`ArticleCard` shows a real headline as a clipping: dim paper with a torn bottom edge, the outlet in Playfair, the date
in mono, the headline in Playfair, and a red marker sweep over the key phrase (that sweep is the screen's one red item).
It's rebuilt from the research pack, not screenshotted: no outlet logos, and the visuals step drops any headline
that isn't in research.md word for word. Script marker: `[ARTICLE: Outlet | Headline | Date | phrase]`.

## Sound

Every animation has a soft interface sound (`Sfx` in components.tsx, files in `video/public/sfx/`, made from
scratch by `tools/make_sfx.py`): whoosh when a window enters, ticks as numbers count, key presses while text types,
a low thud when the red item lands, a marker stroke on clippings. Keep them about 10 to 15 dB under the voice
(`brand: sfx_volume` in config, default 0.35). New animations get a sound from the same set. The finished render is
evened out to YouTube's loudness (-14 LUFS).

## Demo replays

`DemoReplay` (in `components.tsx`) shows a real test from `python -m pipeline demo`: a clean and a messy task
side by side as plain chats (the task as the user's bubble on the right, the AI reply typing out below, checklist ticks, time and cost, the
human verdict), then a scorecard window. Cyan = clean brief / would send; red = messy brief / wouldn't send.
The footer always says it's a replay of one try per task, not a benchmark. Keep it that honest.

## Adding something new (a chart kind, a scene, a thumbnail)

1. Look at the references and the sheet.
2. Build it from `Window`, `Brackets`, `monoLabel`, `SourceTag` and the theme tokens.
3. Check it by eye: add it to `video/src/sample-scenes.json` and render stills
   (`--browser-executable=/opt/pw-browsers/chromium` in the cloud only):
   ```
   cd video
   npx remotion still src/index.ts Main out/still.png --props=src/sample-scenes.json --frame=240 --scale=0.5
   ```
   The sample has no `style`, so it uses the default (evidence). Look at the PNG, fix, and repeat.
4. Run `npx tsc --noEmit -p .` before committing.

For Remotion technique (timing, sequences, transitions, fonts, rendering), use the
`remotion-best-practices` skill in this folder.

## Thumbnails

Built: `Thumbnail` in `video/src/Brand.tsx` (variants number, list, ladder; words come from props, filled by
`python -m pipeline package`). Channel art (`ChannelIcon`, `ChannelBanner`) lives there too.

Same palette and fonts: one huge Barlow Condensed line, one cyan or red element, a window or a paper
scrap as the visual, the grid behind. Readable at phone size; no more than 4 words.
