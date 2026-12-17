"""Automatic review of a video plan (scenes.json) before it is rendered.

Catches the timing slips a viewer would notice: captions that flash by, one-word captions,
quote cards that leave before the narrator finishes reading them, graphics that are cut short
or overlap, charts too crowded to read, and long stretches with nothing but captions on screen.

Times in the report are video times (as YouTube shows them), so they include the title intro.
"""

from __future__ import annotations

import re

MIN_VISIBLE = 1.2      # seconds a caption must stay readable
MIN_WORDS = 3
MAX_WORDS = 18
MIN_OVERLAY = 3.0      # seconds a graphic must stay up
MIN_KEY = 2.0          # keyword callouts are meant to be quick (they're planned at 2.4s)
MAX_BARS = 8
MAX_EMPTY = 6.0        # seconds with only captions on screen (JD, Dec 7: keep these to an absolute minimum)
MIN_CAPTION_SHOWN = 1.5  # keyword mode: a subtitle shown for less than this is hidden instead
FIRST_CLIP = 15.0
MIN_FREE = 2.5         # keyword mode: shorter empty moments between graphics never show subtitles      # JD's rule (Dec 7 2026): a real-voice clip within the first 15 seconds


def _clock(seconds: float) -> str:
    s = int(max(0, seconds))
    return f"{s // 3600}:{s // 60 % 60:02d}:{s % 60:02d}" if s >= 3600 else f"{s // 60}:{s % 60:02d}"


def _overlap(a: float, b: float, c: float, d: float) -> float:
    return max(0.0, min(b, d) - max(a, c))


def busy_spans(plan: dict) -> list[tuple[float, float, object]]:
    """Everything that covers the screen: graphics, footage and chapter cards, as (start, end, item)."""
    spans = [(o["start"], o["end"], o) for o in plan["overlays"]]
    spans += [(b["start"], b["end"], b) for b in plan.get("broll", [])]
    spans += [(c["start"], c["start"] + c.get("card", 2.5), c) for c in plan["chapters"] if c["number"] > 0]
    return sorted(spans, key=lambda x: (x[0], x[1]))


def free_gaps(plan: dict) -> list[tuple[float, float]]:
    """Moments with nothing on screen but the background (where keyword mode shows subtitles)."""
    gaps, t, end = [], 0.0, plan["duration"]
    for a, b, _ in [x for x in busy_spans(plan) if x[0] < end] + [(end, end, None)]:
        if a > t + 0.03:
            gaps.append((t, a))
        t = max(t, b)
    return gaps


def review(plan: dict) -> list[tuple[float, str]]:
    """Every problem found, as (video time in seconds, what's wrong), in time order."""
    intro = float(plan.get("intro") or 0)
    found: list[tuple[float, str]] = []
    cards = [(c["start"], c["start"] + c.get("card", 2.5)) for c in plan["chapters"] if c["number"] > 0]

    def flag(t: float, msg: str) -> None:
        found.append((t + intro, msg))

    caps = plan["captions"]
    for i, c in enumerate(caps):
        text, words = c["text"], c["text"].split()
        if not re.search(r"[A-Za-z0-9]", text):
            flag(c["start"], f'caption with no words in it: "{text}"')
            continue
        shown = (c["end"] - c["start"]) - sum(_overlap(c["start"], c["end"], a, b) for a, b in cards)
        if 0 < shown < MIN_VISIBLE:
            flag(c["start"], f'caption on screen for only {shown:.1f}s: "{text[:60]}"')
        alone = len(caps) == 1 or all(x is None or x["start"] >= c["end"] + 5 or x["end"] <= c["start"] - 5
                                      for x in (caps[i - 1] if i else None, caps[i + 1] if i + 1 < len(caps) else None))
        if len(words) < MIN_WORDS and not alone:
            flag(c["start"], f'caption of only {len(words)} word{"s" if len(words) != 1 else ""}: "{text}"')
        if len(words) > MAX_WORDS:
            flag(c["start"], f"caption too long to read ({len(words)} words): \"{text[:60]}...\"")

    overlays = sorted(plan["overlays"], key=lambda o: o["start"])
    for i, o in enumerate(overlays):
        name = o["kind"] if o["kind"] != "chart" else f'{o["chart"]["kind"].replace("_", " ")} chart'
        length = o["end"] - o["start"]
        if length < (MIN_KEY if o["kind"] == "key" else MIN_OVERLAY):
            flag(o["start"], f"{name} is only up for {length:.1f}s")
        if o["kind"] == "quote" and o.get("spoken_end") and o["end"] < o["spoken_end"] - 0.05:
            flag(o["start"], f'quote card leaves {o["spoken_end"] - o["end"]:.1f}s before the narrator finishes '
                             f'reading it ("{o.get("speaker", "")}")')
        if i + 1 < len(overlays) and overlays[i + 1]["start"] < o["end"] - 0.05:
            flag(overlays[i + 1]["start"], f"two graphics on screen at once ({name} and {overlays[i + 1]['kind']})")
        for a, b in cards:
            if _overlap(o["start"], o["end"], a, b) > 0.05:
                flag(o["start"], f"{name} overlaps a chapter title card")
        if o["kind"] == "chart":
            ch = o["chart"]
            if ch["kind"] == "bar" and len(ch["labels"]) > MAX_BARS:
                flag(o["start"], f'bar chart has {len(ch["labels"])} rows (most that fit is {MAX_BARS}): "{ch["title"][:50]}"')
            if ch["kind"] not in ("statement", "timeline") and len(ch["labels"]) != len(ch["values"]):
                flag(o["start"], f'chart has {len(ch["labels"])} labels but {len(ch["values"])} numbers: "{ch["title"][:50]}"')

        if o["kind"] == "soundbite" and not o.get("src"):
            flag(o["start"], f'soundbite from {o.get("speaker", "")} has no clip yet (save it as clips/soundbite-N.mp4 in the run folder); '
                             "it shows as a quote card with silence")

    # Keyword mode: subtitles only in real pauses between graphics, never flashing up for a moment (JD, Dec 7).
    if plan.get("captions_mode") == "keywords":
        windows = plan.get("caption_windows")
        if windows is None:
            windows = free_gaps(plan)
        for a, b in windows:
            shown = sum(_overlap(a, b, c["start"], c["end"]) for c in caps if not c.get("hide"))
            if 0 < shown and b - a < MIN_FREE:
                flag(a, f"subtitles flash up for only {b - a:.1f}s between graphics")
        for c in caps:
            if c.get("hide"):
                continue
            shown = sum(_overlap(a, b, c["start"], c["end"]) for a, b in windows)
            if 0 < shown < MIN_CAPTION_SHOWN:
                flag(max(c["start"], next(a for a, b in windows if _overlap(a, b, c["start"], c["end"]) > 0)),
                     f'subtitle shows for only {shown:.1f}s: "{c["text"][:50]}"')

    # JD's rule: when the video has clips, the first one starts within the first 15 seconds.
    bites = [o for o in overlays if o["kind"] == "soundbite"]
    if bites and bites[0]["start"] + intro > FIRST_CLIP:
        flag(bites[0]["start"], f"first clip starts after {FIRST_CLIP:.0f}s (move a [SOUNDBITE] up to the opening)")

    # Long stretches where nothing but captions is on screen.
    covered = sorted([(o["start"], o["end"]) for o in overlays]
                     + [(b["start"], b["end"]) for b in plan.get("broll", [])] + cards)
    t = 0.0
    for a, b in covered + [(plan["duration"], plan["duration"])]:
        if a - t > MAX_EMPTY:
            flag(t, f"{a - t:.0f}s with only captions on screen (no graphic or footage)")
        t = max(t, b)

    return sorted(found)


FOOTAGE_MAX = 0.25  # JD's target (Dec 16): about 80% motion graphics, 20% stock footage (flag past 25%)


def mix(plan: dict) -> dict:
    """Share of screen time: graphics (incl. clips and chapter cards), stock footage, nothing but subtitles."""
    end = plan["duration"]
    graphics = sorted([(o["start"], min(o["end"], end)) for o in plan["overlays"]]
                      + [(c["start"], c["start"] + c.get("card", 2.5)) for c in plan["chapters"] if c["number"] > 0])
    covered, t = 0.0, 0.0
    for a, b in graphics:
        a = max(a, t)
        if b > a:
            covered += b - a
            t = b
    footage = sum(max(0.0, min(b["end"], end) - b["start"]) for b in plan.get("broll", []))
    empty = sum(b - a for a, b in free_gaps(plan))
    return {"graphics": covered / end, "footage": footage / end, "empty": empty / end}


def report(plan: dict) -> str:
    issues = review(plan)
    m = mix(plan)
    share = (f"Screen time: {m['graphics']:.0%} graphics, {m['footage']:.0%} stock footage, "
             f"{m['empty']:.0%} subtitles only (target: about 80 / 20 / 0).\n")
    if m["footage"] > FOOTAGE_MAX:
        issues = issues + [(0.0, f"stock footage is {m['footage']:.0%} of the video (target about 20%): "
                                 "the script needs more [SCENE] markers where the footage is")]
    if not issues:
        return share + "All checks passed: captions, quotes, graphics and pacing look right.\n"
    lines = [f"{len(issues)} thing{'s' if len(issues) != 1 else ''} to look at (times are as YouTube shows them):"]
    lines += [f"  {_clock(t)}  {msg}" for t, msg in issues]
    return share + "\n".join(lines) + "\n"
