"""Command line entry point.

    python -m pipeline topics                  # step 1: propose and rank topics
    python -m pipeline research "Title" ...    # step 2: build a sourced research pack
    python -m pipeline followup runs/<folder>  # step 2b: fill the research pack's open questions
    python -m pipeline script runs/<folder>    # step 3: draft the narration script
    python -m pipeline voice-test "A" "B"      # compare voices on one sample
    python -m pipeline voice runs/<folder>     # step 4: narrate the script
    python -m pipeline demo runs/<folder>      # step 4b: run the script's on-screen tests for real
    python -m pipeline visuals runs/<folder>   # step 5: graphics and the finished video
    python -m pipeline package runs/<folder>   # step 6: title, description, captions, thumbnails
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from . import clips, demo, llm, music, package, steps, visuals, voice


def main() -> None:
    p = argparse.ArgumentParser(prog="pipeline", description="AI channel production pipeline")
    sub = p.add_subparsers(dest="cmd", required=True)

    t = sub.add_parser("topics", help="Step 1: search recent AI news and propose ranked topics")
    t.add_argument("--count", type=int, default=5)
    t.add_argument("--days", type=int, default=14, help="How far back to look")

    r = sub.add_parser("research", help="Step 2: build a sourced research pack for one topic")
    r.add_argument("title")
    r.add_argument("--lane", default="")
    r.add_argument("--claim", default="", help="The core claim or question the video answers")
    r.add_argument("--notes", default="", help="Your angle or anything the research should cover")

    f = sub.add_parser("followup", help="Step 2b: search only for the research pack's open questions")
    f.add_argument("run", type=Path, help="The run folder that holds research.md")
    f.add_argument("--focus", default="", help="Which questions matter most, e.g. 'the auction result and the privacy policy'")

    s = sub.add_parser("script", help="Step 3: draft the narration script from a research pack")
    s.add_argument("run", type=Path, help="The run folder that holds research.md")
    s.add_argument("--framing", default="", help="Framing device, e.g. 'five curves'")
    s.add_argument("--angle", default="", help="Your take, which the script should argue")

    v = sub.add_parser("voice", help="Step 4: narrate script.md with ElevenLabs")
    v.add_argument("run", type=Path, help="The run folder that holds script.md")
    v.add_argument("--voice", default="", help="Voice name; defaults to voice: name: in channel.yaml")
    v.add_argument("--yes", action="store_true", help="Skip the quota confirmation")
    v.add_argument("--only", default="", help="Re-voice only these parts, e.g. 3,4 (the rest keep last time's narration)")
    v.add_argument("--tempo", type=float, default=0.0,
                   help="Speed up or slow down the existing narration (e.g. 1.1) without using ElevenLabs again")

    sub.add_parser("voices", help="List the voices in your ElevenLabs account")

    vt = sub.add_parser("voice-test", help="Read one sample with several voices to compare them")
    vt.add_argument("names", nargs="+", help='Voice names, e.g. "Brian" "Alice"')
    vt.add_argument("--yes", action="store_true")
    vt.add_argument("--models", nargs="+", default=None,
                    help="Compare models too, e.g. --models eleven_multilingual_v2 eleven_v4")

    d = sub.add_parser("demo", help="Step 4b: run the script's [DEMO] tests for real and score them")
    d.add_argument("run", type=Path, help="The run folder that holds script.md")
    d.add_argument("--replan", action="store_true", help="Design a new test instead of reusing the saved one")
    d.add_argument("--ask", action="store_true", help="Give the 'would you send it?' verdicts yourself")
    d.add_argument("--yes", action="store_true", help=argparse.SUPPRESS)

    vis = sub.add_parser("visuals", help="Step 5: animated graphics and the finished video")
    vis.add_argument("run", type=Path, help="The run folder that holds script.md and narration/")
    vis.add_argument("--draft", action="store_true", help="Quick half-size render to check timing")
    vis.add_argument("--plan", action="store_true", help="Only write video/scenes.json, don't render")
    vis.add_argument("--no-footage", action="store_true", help="Skip stock footage")
    vis.add_argument("--reuse", action="store_true", help="Re-render with the same charts and footage as last time")
    vis.add_argument("--yes", action="store_true", help="Render even if the automatic checks find something")
    vis.add_argument("--browser", default="", help=argparse.SUPPRESS)

    cl = sub.add_parser("clip", help="Cut a soundbite out of a screen recording into the run's clips folder")
    cl.add_argument("run", type=Path, help="The run folder")
    cl.add_argument("recording", type=Path, help="Your screen recording (.mp4)")
    cl.add_argument("--start", required=True, help="When the words start in the recording, e.g. 4.5 or 0:04.5")
    cl.add_argument("--end", required=True, help="When the words end, e.g. 9 or 0:09")
    cl.add_argument("--number", type=int, default=0, help="Soundbite number; default is the next free one")

    mu = sub.add_parser("music", help="Add background music to a video that's already rendered (no re-render)")
    mu.add_argument("run", type=Path, help="The run folder, after the visuals step")

    pk = sub.add_parser("package", help="Step 6: everything the upload needs (title, description, captions, thumbnails)")
    pk.add_argument("run", type=Path, help="The run folder, after the visuals step")
    pk.add_argument("--no-thumbs", action="store_true", help="Skip drawing the thumbnails")
    pk.add_argument("--browser", default="", help=argparse.SUPPRESS)

    a = p.parse_args()
    if a.cmd in ("voice", "voices", "voice-test"):
        if a.cmd == "voices":
            for item in voice.list_voices():
                print(f"{item['name']}  ({item['voice_id']})")
        elif a.cmd == "voice-test":
            out = voice.voice_test(a.names, a.yes, a.models)
            print(f"Samples written to {out}. Listen and pick one.")
        elif a.tempo:
            out = voice.retime(a.run, a.tempo)
            print(f"Narration re-timed: {out}. Listen to a minute of it to check it still sounds natural.")
        else:
            only = {int(x) for x in a.only.replace(" ", "").split(",") if x}
            out = voice.narrate(a.run, a.voice, a.yes, only)
            print(f"Narration written to {out}. Listen through before the edit.")
        return
    if a.cmd == "clip":
        out = clips.cut(a.run, a.recording, a.start, a.end, a.number)
        print(f"Saved {out}. Play it once to check it starts and ends cleanly.")
        return
    if a.cmd == "topics":
        out = steps.propose_topics(a.count, a.days)
        print(f"Topics written to {out}/topics.md")
    elif a.cmd == "research":
        run = steps.research(a.title, a.lane, a.claim, a.notes)
        print(f"Research pack written to {run}/research.md. Check the key facts before scripting.")
    elif a.cmd == "visuals":
        out = visuals.render(a.run, a.draft, a.plan, a.browser, footage=not a.no_footage, reuse=a.reuse, yes=a.yes)
        print(f"Done: {out}")
    elif a.cmd == "music":
        out = music.add_to_finished(a.run)
        creds = music.credits(json.loads((a.run / "video" / "music.json").read_text(encoding="utf-8")))
        print(f"Done: {out}")
        if creds:
            print("\nAdd these lines to the description (the music licence requires it):\nMUSIC\n" + "\n".join(creds))
    elif a.cmd == "package":
        out = package.package(a.run, a.browser, thumbs=not a.no_thumbs)
        print(f"Upload kit written to {out}. Read the description and pick a title before uploading.")
    elif a.cmd == "demo":
        for path in demo.run_demos(a.run, a.replan, a.yes, a.ask):
            print(f"Results saved to {path} (readable copy: {path.with_suffix('.md')}).")
    elif a.cmd == "followup":
        path = steps.followup(a.run, a.focus)
        print(f"Follow-up added to the end of {path}. Check the Answers and Corrections sections.")
    elif a.cmd == "script":
        path = steps.draft_script(a.run, a.framing, a.angle)
        print(f"Script draft written to {path}. Rewrite the take before voicing it.")
    print(llm.spend.report())


if __name__ == "__main__":
    main()
