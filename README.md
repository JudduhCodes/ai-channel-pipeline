# AI channel pipeline

Production pipeline for a faceless, long-form YouTube channel about AI.

**Channel promise:** What AI is changing, and what it means for you, shown with evidence.

Every step writes a Markdown file you read and edit before running the next step. Nothing is published without your review.

## Steps

| # | Step | Status | Your part |
|---|---|---|---|
| 1 | Topic ideas: search recent AI news, propose and rank 5 topics | Built | Pick one (5 min) |
| 2 | Research pack: primary sources, key facts, quotes, chart data | Built | Check key numbers (30 min) |
| 2b | Follow-up: search only for the research pack's open questions, append answers | Built | Check the Answers and Corrections (10 min) |
| 3 | Script draft in the six-part formula | Built | Rewrite the take (60 min) |
| 4 | Voice: ElevenLabs narration, one file per chapter plus the full track | Built | Listen through (15 min) |
| 5 | Visuals: captions timed to the voice, chapter cards, quote cards, charts built from the research pack, assembled into the video | Built | Review a draft (15 min) |
| 6 | Watch-through | Manual | 20 to 30 min |
| 7 | Title, thumbnail, scheduled upload via YouTube API | Planned | Pick title (10 min) |
| 8 | Shorts cut from the finished video | Planned | None |

## Setup

1. Install Python 3.10 or newer.
2. In this folder:
   ```bash
   python -m venv .venv
   source .venv/bin/activate        # Windows: .venv\Scripts\activate
   pip install -r requirements.txt
   ```
3. Copy `.env.example` to `.env` and paste your Anthropic API key after `ANTHROPIC_API_KEY=`. Get a key at console.anthropic.com. `.env` is ignored by git, so the key never gets committed. Never paste keys into chat.

## Running it

```bash
# Step 1: topic ideas -> runs/topics-<date>/topics.md
python -m pipeline topics

# Step 2: research pack for the topic you picked -> runs/<date>-<title>/research.md
python -m pipeline research "Why 2027 Could Change Every Office Job" \
  --lane "AI and work" \
  --claim "Which kinds of office work AI can already do end to end" \
  --notes "Focus on what a normal office worker should expect next year"

# Step 2b: fill the open questions -> appended to research.md (also saved as followup-<date>.md)
python -m pipeline followup runs/2026-12-02-why-2027-could-change-every-office-job \
  --focus "the latest court ruling and the exact policy wording"

# Step 3: script draft -> runs/<date>-<title>/script.md
python -m pipeline script runs/2026-12-02-why-2027-could-change-every-office-job \
  --framing "a ladder of jobs, from easiest to check to hardest" \
  --angle "Jobs with an answer key go first; judgment work gets more valuable"
```

The script step sizes the script to the video length in `config/channel.yaml` (`format: aim_minutes`) at the
narrator's real pace. It counts the spoken words afterwards and, if the draft is too short or too long,
asks Claude to lengthen or trim it (at most twice). Each voice run measures the real pace and saves it to
`runs/pace.json`, so the next script is sized to it.

### On-screen tests (step 4b)

When the script has a `[DEMO: ...]` line, run the test for real instead of recording your screen:

```bash
python -m pipeline demo runs/<folder>
```

Claude designs a small test from the demo line (clean and messy versions of real tasks, each with a
checklist), shows you the tasks, and asks before running them. The AI under test (`ai: demo_model` in
`config/channel.yaml`) gets each task once with no help; its answer, time and cost are saved, a separate
check marks the checklist, and an AI reviewer playing an experienced professional decides "would I send this as-is?" (add `--ask` to give those verdicts yourself; the video says who judged).
Results go to `runs/<folder>/demo/` (`demo-1.md` is the readable copy). The visuals step replays them on
screen: the clean and messy task side by side, then a scorecard. Run it before `visuals`.

### Voice (step 4)

Add `ELEVENLABS_API_KEY=` to `.env`, then:

```bash
python -m pipeline voices                        # the voices in your account
python -m pipeline voice-test "Brian" "Alice"    # same sample in each voice -> runs/voice-tests/
python -m pipeline voice runs/<folder>           # narrate script.md -> runs/<folder>/narration/
```

Set the chosen voice under `voice: name:` in `config/channel.yaml`. Every voice command shows how much of your monthly ElevenLabs quota it will use and asks before sending anything.

### Visuals (step 5)

One-time setup: install Node.js (`winget install OpenJS.NodeJS.LTS`), then open a new PowerShell window. The first render installs the graphics tools in `video/` by itself.

```bash
python -m pipeline visuals runs/<folder> --draft   # quick half-size render to check timing (a few minutes)
python -m pipeline visuals runs/<folder>           # full 1080p video -> runs/<folder>/video/
python -m pipeline visuals runs/<folder> --reuse   # re-make it with the same charts and footage (no new costs)
```

Script markers the visuals step understands: `[SCENE: grid|people|flow|icons|stamp: what it shows]` (an explainer picture, see video/src/scenes.tsx), `[CHART]`, `[QUOTE]`, `[ARTICLE]`, `[DEMO]`, plus `[KEY: two to four words]` (big keyword callout), `[POST: name | @handle | date | "exact words" | phrase]` (a real post, words must be in research.md) and `[SOUNDBITE: speaker | role | where, date | "exact words"]` (a few seconds of a real person speaking: save the clip as `runs\<folder>\clips\soundbite-1.mp4`, `-2`, ... in script order; the narration pauses while it plays, and until the file is there it shows as a quote card and the checks flag it). Grab a clip with Windows' Snipping Tool (Record, with sound) from an official video, then cut it to just the words with `python -m pipeline clip <run> <recording.mp4> --start 4.5 --end 9` (saves the next `clips\soundbite-N.mp4`, sized to 1080p with tiny fades).

Before rendering, the plan is checked automatically. Anything a viewer would notice is listed with its
time in the video and saved to `video/checks.txt`: captions that flash by, captions of one or two words,
quote cards that leave before the narrator finishes reading them, graphics cut short or overlapping,
bar charts too crowded to read, and stretches over 20 seconds with nothing but captions. A full render
stops to ask before going ahead if anything is listed (add `--yes` to skip the question).

Every video ends with a 20-second "Case closed" outro with empty frames for YouTube's end screen (in YouTube Studio's Video elements step, add an end screen with two videos and Subscribe, and drag them onto the frames; `outro_seconds` in `config/channel.yaml`, 0 turns it off). Quiet background music plays under the narration: the tracks listed under `music:` in `config/channel.yaml` (files in `Exhibit Next\Music\`), levelled, dipped under the voice and crossfaded; any credit a track needs goes into the description automatically. Sound effects play under every animation (set `sfx_volume` under `brand:` in `config/channel.yaml`; 0 turns them off), and the finished video's sound is evened out to YouTube's loudness. News clippings come from `[ARTICLE: Outlet | Headline | Date | phrase]` lines in the script; the headline must appear word for word in research.md.

Stock footage: add a free Pixabay key (shown on pixabay.com/api/docs once you're logged in) as `PIXABAY_API_KEY=` in `.env` (a Pexels key as `PEXELS_API_KEY=` also works), and quiet stretches of narration get matching footage behind the captions. Credits are listed in `video/footage-credits.txt` (optional under both licenses). Use `--no-footage` to skip it.

Charts are built from the script's `[CHART: ...]` notes using only numbers in the research pack, and show their source on screen. `[QUOTE: ...]` becomes a quote card. `[DEMO: ...]` becomes a dashed placeholder card for a demo you record yourself. To change the look (colors, fonts, layouts), edit `video/src/theme.ts` and `video/src/components.tsx`, or preview with `cd video` then `npx remotion studio`.

Graphics use [Remotion](https://www.remotion.dev), free for individuals and companies of up to three people.

## How it works

- `config/channel.yaml`: promise, lanes, video length and the guardrails every step follows. Edit it to steer the channel.
- `prompts/`: the instructions for each step. Edit them to change tone or structure.
- `pipeline/llm.py`: calls Claude Opus 5.5 with web search and web fetch for research, streaming for long outputs, and automatic fallback if a request is declined.
- `runs/`: one folder per video. Not committed to git.

## Cost

Roughly a few dollars per video for steps 1 to 3 at current Claude prices (Opus 5.5: $4 per million input tokens, $20 per million output tokens), plus web search fees. This is an estimate; check your usage in the Anthropic console after the first run.

## Step 6: the upload kit

```
python -m pipeline package runs\<folder>
```

After the visuals step. Writes `runs\<folder>\upload\`: three title options (`titles.txt`), the description with chapters,
how any test was run, sources and the AI-voice note (`description.txt`, plus `pinned-comment.txt` if the sources don't fit
in 5,000 characters), `tags.txt`, exact captions (`captions-en.srt`) and three thumbnails to upload together under
YouTube's Test & compare. A number thumbnail is dropped if its number isn't in research.md. Costs a few cents.
